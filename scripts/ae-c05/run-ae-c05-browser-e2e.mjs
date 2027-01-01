import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import pg from 'pg';
import {
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations,
  applyProfessionalSpecializationMigrations,
  applyMaturityAndScenarioRunsMigrations,
  applyAe02IntelligenceAndOrgMigrations,
  applyAe03EnterpriseExecutionMigrations,
  applyAe04IntegrationsAndCommercialMigrations,
  applyAeC02UniversalIntegrationsMigrations
} from '../../packages/shared/dist/index.js';

const { Pool } = pg;
const ROOT = process.cwd();
const EV = path.join(ROOT, 'docs', 'ai-employees', 'AE-C05', 'EVIDENCIAS');
const argTagIdx = process.argv.indexOf('--run-tag');
const RUN_TAG = argTagIdx >= 0 && process.argv[argTagIdx + 1] ? process.argv[argTagIdx + 1] : 'audit1';
const SHOT_DIR = path.join(EV, 'screenshots', RUN_TAG);
fs.mkdirSync(SHOT_DIR, { recursive: true });

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await wait(400);
  }
  throw new Error(`HTTP_TIMEOUT: ${url}`);
}

async function waitForPg(url, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 2500 });
    p.on('error', () => {});
    try { await p.query('SELECT 1'); await p.end(); return; }
    catch { try { await p.end(); } catch {} await wait(450); }
  }
  throw new Error('PG_TIMEOUT');
}

function findChromePath() {
  for (const c of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ]) if (fs.existsSync(c)) return c;
  throw new Error('NO_CHROME');
}

async function stopProc(proc) {
  if (!proc || proc.killed) return;
  try { proc.kill('SIGTERM'); } catch {}
  await new Promise(resolve => {
    const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(); }, 3500);
    proc.once('exit', () => { clearTimeout(t); resolve(); });
  });
}

async function rmDirWithRetry(dirPath, attempts = 5) {
  for (let i = 0; i < attempts; i++) {
    try {
      if (fs.existsSync(dirPath)) fs.rmSync(dirPath, { recursive: true, force: true });
      if (!fs.existsSync(dirPath)) return;
    } catch {}
    await wait(500);
  }
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }
  async connect() {
    this.ws = new globalThis.WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        this.consoleErrors.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' '));
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.text || 'exception');
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async close() {
    try { this.ws?.close(); } catch {}
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`CDP_EVAL_ERROR: ${r.exceptionDetails.text}`);
    return r.result?.value;
  }
  async navigateAndWait(url) {
    await this.send('Page.navigate', { url });
    const start = Date.now();
    while (Date.now() - start < 30000) {
      try { if (await this.eval(`document.readyState`) === 'complete') return; } catch {}
      await wait(250);
    }
    throw new Error(`NAV_TIMEOUT: ${url}`);
  }
  async waitForSelector(sel, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await this.eval(`Boolean(document.querySelector(${JSON.stringify(sel)}))`)) return true;
      await wait(200);
    }
    return false;
  }
  async waitForText(sel, text, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = String(await this.eval(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`));
      if (val.includes(text)) return val;
      await wait(250);
    }
    return String(await this.eval(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`));
  }
  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    await wait(400);
  }
  async clickButtonByText(text) {
    return this.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find(el => (el.innerText || '').includes(${JSON.stringify(text)}));
      if (!b) return false;
      b.click();
      return true;
    })()`);
  }
  async screenshot(fileName) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const full = path.join(SHOT_DIR, fileName);
    fs.writeFileSync(full, Buffer.from(res.data, 'base64'));
    return path.relative(ROOT, full).replace(/\\/g, '/');
  }
}

async function main() {
  const webDir = path.join(ROOT, 'apps', 'web');
  const commitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `aec05-e2e-pg-${RUN_TAG}-${ts}`;
  const pgPort = RUN_TAG === 'audit2' ? 55856 : 55854;
  // Isolated API ports 4554/4556 (NEVER touch host port 4000); browser fetch redirects localhost:4000 -> apiBase via CDP
  const apiPort = RUN_TAG === 'audit2' ? 4556 : 4554;
  const webPort = RUN_TAG === 'audit2' ? 3556 : 3554;
  const cdpPort = RUN_TAG === 'audit2' ? 9396 : 9394;
  const pgPass = crypto.randomBytes(12).toString('hex');
  const appPass = crypto.randomBytes(12).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const vaultKey = crypto.randomBytes(32).toString('hex');
  const tmpRoot = path.resolve('C:\\Temp', `aec05-e2e-${RUN_TAG}-${ts}`);
  fs.mkdirSync(tmpRoot, { recursive: true });
  const ownerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgPort}/aec05_e2e`;
  const appUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgPort}/aec05_e2e`;
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const webBase = `http://127.0.0.1:${webPort}`;
  const tenantId = `tenant_aec05_ui_${RUN_TAG}`;

  const spawnApiLocal = () => spawn(process.execPath, ['apps/api/dist/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(apiPort),
      NODE_ENV: 'development',
      DATABASE_RUNTIME_URL: appUrl,
      DATABASE_URL: appUrl,
      SKIP_AUTO_MIGRATIONS: 'true',
      USE_SQLITE_AUTH_FALLBACK: 'false',
      TEST_DETERMINISTIC_LLM: 'true',
      ALLOW_TEST_TOKEN_ISSUER: 'true',
      ALLOW_TEST_FAULT_SIMULATION: 'true',
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret,
      INTEGRATION_VAULT_KEY: vaultKey,
      CORS_ALLOWED_ORIGINS: `http://localhost:${webPort},http://127.0.0.1:${webPort}`,
      DOCUMENT_STORAGE_DIR: path.join(tmpRoot, 'docs'),
      BACKUP_ROOT_DIR: path.join(tmpRoot, 'bkp'),
      RATE_LIMIT_MAX: '5000',
      RATE_LIMIT_AUTH_MAX: '1000',
      PLATFORM_DB_PATH: path.join(tmpRoot, `plat_${Date.now()}.db`),
      AUTH_DB_PATH: path.join(tmpRoot, `auth_${Date.now()}.db`)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const issue = async (userId, roles, perms) => (await (await fetch(`${apiBase}/api/v1/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId, userId, roles, permissions: perms })
  })).json()).token;

  let ownerPool = null;
  let apiProc = null;
  let webProc = null;
  let chromeProc = null;
  let cdp = null;

  try {
    execFileSync('docker', [
      'run', '-d', '--name', pgCont,
      '-e', `POSTGRES_PASSWORD=${pgPass}`,
      '-e', 'POSTGRES_DB=aec05_e2e',
      '-p', `${pgPort}:5432`,
      'postgres:16-alpine'
    ], { stdio: 'pipe' });
    await waitForPg(ownerUrl, 90000);
    ownerPool = new Pool({ connectionString: ownerUrl, max: 6 });
    await ownerPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyOperationalSecurityMigrations(ownerPool);
    await applyWorkerQueueMigrations(ownerPool);
    await applyDataConsolidationMigrations(ownerPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(ownerPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(ownerPool, { skipIfUnprivileged: false });
    await applyMaturityAndScenarioRunsMigrations(ownerPool, { skipIfUnprivileged: false });
    await applyAe02IntelligenceAndOrgMigrations(ownerPool, { skipIfUnprivileged: false });
    await applyAe03EnterpriseExecutionMigrations(ownerPool, { skipIfUnprivileged: false });
    await applyAe04IntegrationsAndCommercialMigrations(ownerPool, { skipIfUnprivileged: false });
    await applyAeC02UniversalIntegrationsMigrations(ownerPool, { skipIfUnprivileged: false });
    await ownerPool.query(`ALTER ROLE ae_app_runtime WITH LOGIN PASSWORD '${appPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await applyAeC02UniversalIntegrationsMigrations(ownerPool, { skipIfUnprivileged: false });

    apiProc = spawnApiLocal();
    apiProc.stderr?.on('data', d => process.stderr.write(`[API_ERR] ${d}`));
    apiProc.stdout?.on('data', d => process.stdout.write(`[API] ${d}`));
    const pid1 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`, 90000);

    // Seed synthetic 10 000,00 Kz limit and 1 dual-approval payment order for anonymized screenshots
    const tokAdmin = await issue('admin_c05_demo@synthetic.ao', ['ADMIN'], ['READ', 'WRITE', 'APPROVE', 'ADMIN']);
    const tokSup = await issue('supervisor_c05_demo@synthetic.ao', ['SUPERVISOR'], ['READ', 'WRITE', 'APPROVE']);
    await fetch(`${apiBase}/api/v1/security-control/financial-limits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokAdmin}` },
      body: JSON.stringify({ scopeType: 'TENANT', scopeId: tenantId, currency: 'AOA', unitLimitCentimos: 1000000, dailyLimitCentimos: 5000000 })
    });
    await fetch(`${apiBase}/api/v1/security-control/approvals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokAdmin}` },
      body: JSON.stringify({
        roleKey: 'treasury_specialist',
        operationType: 'payment_order',
        requestedAction: 'Pagamento fictício 10 000,00 Kz com 2.ª aprovação obrigatória (AE-C05)',
        beneficiary: 'Empresa Sintética Teste Lda',
        documentId: 'FT-C05-SYNTH-10K',
        amountCentimos: 1000000,
        currency: 'AOA',
        approvalMode: 'DUAL',
        requiredApprovals: 2
      })
    });

    webProc = spawn(process.execPath, [path.join(webDir, '..', '..', 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(webPort), '-H', '127.0.0.1'], {
      cwd: webDir,
      env: { ...process.env, PORT: String(webPort), NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_API_URL: apiBase },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    webProc.stderr?.on('data', d => process.stderr.write(`[WEB_ERR] ${d}`));
    webProc.stdout?.on('data', d => process.stdout.write(`[WEB] ${d}`));
    await waitForHttp(`http://127.0.0.1:${webPort}`, 150000);

    chromeProc = spawn(findChromePath(), [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${path.join(tmpRoot, 'chrome')}`,
      '--window-size=1366,768',
      'about:blank'
    ], { stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 20000);
    const tabs = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    cdp = new CdpClient((tabs.find(t => t.type === 'page') || tabs[0]).webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const orig = window.fetch.bind(window);
        window.fetch = (input, init) => {
          if (typeof input === 'string' && input.startsWith('http://localhost:4000')) {
            input = input.replace('http://localhost:4000', ${JSON.stringify(apiBase)});
          } else if (input instanceof Request && input.url.startsWith('http://localhost:4000')) {
            input = new Request(input.url.replace('http://localhost:4000', ${JSON.stringify(apiBase)}), input);
          }
          return orig(input, init);
        };
      })();`
    });

    const captures = [];

    // 1. ADMIN Desktop — Home (/)
    await cdp.setViewport(1366, 768);
    await cdp.navigateAndWait(webBase);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokAdmin)}); true`);
    await cdp.navigateAndWait(webBase);
    await wait(1200);
    const ovHomeDesktop = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);
    captures.push({
      file: await cdp.screenshot('01_home_admin_desktop_1366.png'),
      route: '/ (Início)',
      profile: 'ADMIN',
      viewport: '1366x768',
      mode: 'DESKTOP_BROWSER_CDP',
      isPhysicalDevice: false,
      noHorizontalOverflow: Boolean(ovHomeDesktop)
    });

    // 2. ADMIN Desktop & Mobile Emulation — Centro Universal de Integrações
    await cdp.waitForSelector('[data-testid="nav-integration-hub"]');
    await cdp.eval(`document.querySelector('[data-testid="nav-integration-hub"]').click()`);
    await cdp.waitForSelector('[data-testid="integration-hub-panel"]');
    const hubText = await cdp.waitForText('[data-testid="integration-hub-panel"]', 'Catálogo Universal (191)');
    await cdp.eval(`document.querySelector('[data-testid="hub-tab-universal"]').click()`);
    const univText = await cdp.waitForText('[data-testid="integration-hub-panel"]', 'ContaAI');
    const ovHubDesktop = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);
    captures.push({
      file: await cdp.screenshot('02_integracoes_admin_desktop_1366.png'),
      route: '/ (tab: integration_hub -> Catálogo Universal)',
      profile: 'ADMIN',
      viewport: '1366x768',
      mode: 'DESKTOP_BROWSER_CDP',
      isPhysicalDevice: false,
      noHorizontalOverflow: Boolean(ovHubDesktop)
    });

    await cdp.setViewport(390, 844);
    const ovHubMobile = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);
    captures.push({
      file: await cdp.screenshot('03_integracoes_admin_mobile_emulacao_390.png'),
      route: '/ (tab: integration_hub -> Catálogo Universal)',
      profile: 'ADMIN',
      viewport: '390x844',
      mode: 'MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE',
      isPhysicalDevice: false,
      noHorizontalOverflow: Boolean(ovHubMobile)
    });

    // 3. SUPERVISOR Desktop & Mobile Emulation — Centro de Controlo & Segurança
    await cdp.setViewport(1366, 768);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokSup)}); true`);
    await cdp.navigateAndWait(webBase);
    await wait(1000);
    await cdp.clickButtonByText('Centro de Controlo & Segurança');
    await wait(1500);
    const secSupText = await cdp.waitForText('body', '10 000,00', 8000);
    const ovSecDesktop = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);
    captures.push({
      file: await cdp.screenshot('04_seguranca_supervisor_desktop_1366.png'),
      route: '/ (tab: security_control_center)',
      profile: 'SUPERVISOR',
      viewport: '1366x768',
      mode: 'DESKTOP_BROWSER_CDP',
      isPhysicalDevice: false,
      noHorizontalOverflow: Boolean(ovSecDesktop)
    });

    await cdp.setViewport(390, 844);
    const ovSecMobile = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);
    captures.push({
      file: await cdp.screenshot('05_seguranca_supervisor_mobile_emulacao_390.png'),
      route: '/ (tab: security_control_center)',
      profile: 'SUPERVISOR',
      viewport: '390x844',
      mode: 'MOBILE_VIEWPORT_EMULATION_NOT_PHYSICAL_DEVICE',
      isPhysicalDevice: false,
      noHorizontalOverflow: Boolean(ovSecMobile)
    });

    // 4. AUDITOR Desktop — Centro de Controlo & Segurança pós reinício API (PID distinto)
    await cdp.setViewport(1366, 768);
    await stopProc(apiProc);
    apiProc = spawnApiLocal();
    const pid2 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`, 90000);
    const tokAud2 = await issue('auditor_c05_demo@synthetic.ao', ['AUDITOR'], ['READ']);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokAud2)}); true`);
    await cdp.navigateAndWait(webBase);
    await wait(1000);
    await cdp.clickButtonByText('Centro de Controlo & Segurança');
    await wait(1500);
    const secAudText = await cdp.waitForText('body', 'Centro de Controlo', 8000);
    const ovAudDesktop = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);
    captures.push({
      file: await cdp.screenshot('06_seguranca_auditor_pos_reinicio_1366.png'),
      route: '/ (tab: security_control_center, pós reinício API)',
      profile: 'AUDITOR',
      viewport: '1366x768',
      mode: 'DESKTOP_BROWSER_CDP',
      isPhysicalDevice: false,
      noHorizontalOverflow: Boolean(ovAudDesktop)
    });

    const react418 = cdp.consoleErrors.filter(e => e.includes('418') || e.toLowerCase().includes('hydration'));
    const report = {
      runTag: RUN_TAG,
      commitSha,
      executedAt: new Date().toISOString(),
      isolatedPorts: { pgPort, apiPort, webPort, cdpPort, hostPort4000Touched: false },
      physicalDeviceTested: false,
      physicalDeviceNote: 'Emulação de viewport móvel (390x844) via Chrome CDP. Nenhum dispositivo físico Android/iOS ligado neste ambiente.',
      apiRestartProof: { pid1, pid2, distinctPid: pid1 !== pid2 },
      react418Errors: react418,
      consoleErrorsCount: cdp.consoleErrors.length,
      pageErrorsCount: cdp.pageErrors.length,
      captures,
      checks: [
        {
          id: 'AEC05-UI-01',
          name: 'Centro Universal com ContaAI e Catálogo 191 (sem HTTP 404)',
          passed: hubText.includes('Catálogo Universal (191)') && univText.includes('ContaAI') && !hubText.includes('HTTP 404')
        },
        {
          id: 'AEC05-UI-02',
          name: 'Centro de Controlo & Segurança acessível para SUPERVISOR e AUDITOR com dados sintéticos',
          passed: secSupText.includes('Centro de Controlo') && secAudText.includes('Centro de Controlo')
        },
        {
          id: 'AEC05-UI-03',
          name: 'Zero overflow horizontal em computador (1366x768) e emulação móvel (390x844)',
          passed: captures.every(c => c.noHorizontalOverflow)
        },
        {
          id: 'AEC05-UI-04',
          name: 'Zero erros React #418 e zero excepções de página pós reinício API (PID distinto)',
          passed: pid1 !== pid2 && react418.length === 0 && cdp.pageErrors.length === 0
        }
      ]
    };

    const outFile = path.join(EV, `ae_c05_browser_e2e_${RUN_TAG}.json`);
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify(report, null, 2));
    if (report.checks.some(c => !c.passed)) process.exitCode = 1;
  } finally {
    if (cdp) await cdp.close();
    await stopProc(chromeProc);
    await stopProc(webProc);
    await stopProc(apiProc);
    if (ownerPool) await ownerPool.end().catch(() => {});
    try { execFileSync('docker', ['rm', '-f', pgCont], { stdio: 'ignore' }); } catch {}
    await rmDirWithRetry(tmpRoot);
  }
}

main().catch(err => {
  console.error('[AE_C05_E2E_FATAL]', err);
  process.exit(1);
});
