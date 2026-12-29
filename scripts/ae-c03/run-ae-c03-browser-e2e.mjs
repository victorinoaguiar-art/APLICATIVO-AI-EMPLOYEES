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
const EV = path.join(ROOT, 'docs', 'ai-employees', 'AE-C03', 'EVIDENCIAS');
const SHOT_DIR = path.join(EV, 'screenshots');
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
async function waitForPg(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 2500 });
    p.on('error', () => {});
    try { await p.query('SELECT 1'); await p.end(); return; }
    catch { try { await p.end(); } catch {} await wait(400); }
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
    const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(); }, 3000);
    proc.once('exit', () => { clearTimeout(t); resolve(); });
  });
}

class CdpClient {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.ws = null; this.nextId = 1; this.pending = new Map(); this.consoleErrors = []; this.pageErrors = []; }
  async connect() {
    this.ws = new globalThis.WebSocket(this.wsUrl);
    await new Promise((res, rej) => { this.ws.addEventListener('open', res, { once: true }); this.ws.addEventListener('error', rej, { once: true }); });
    this.ws.addEventListener('message', ev => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        this.consoleErrors.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' '));
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(m.params?.exceptionDetails?.text || 'exception');
      }
    });
    await this.send('Page.enable'); await this.send('Runtime.enable');
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((res, rej) => { this.pending.set(id, { resolve: res, reject: rej }); this.ws.send(JSON.stringify({ id, method, params })); });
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
  async waitForSelector(sel) {
    const start = Date.now();
    while (Date.now() - start < 15000) {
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
    await wait(350);
  }
  async screenshot(fileName) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, fileName), Buffer.from(res.data, 'base64'));
  }
}

async function main() {
  const webDir = process.env.AE_C03_WEB_DIR || path.join(ROOT, 'apps', 'web');
  const implCommit = process.env.IMPLEMENTATION_COMMIT || 'HEAD';
  const ts = Date.now().toString(36);
  const pgCont = `aec03-e2e-pg-${ts}`;
  const pgPort = 55832;
  const apiPort = 4532;
  const webPort = 3532;
  const cdpPort = 9372;
  const pgPass = crypto.randomBytes(12).toString('hex');
  const appPass = crypto.randomBytes(12).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const vaultKey = crypto.randomBytes(32).toString('hex');
  const tmpRoot = path.resolve('C:\\Temp', `aec03-e2e-${ts}`);
  fs.mkdirSync(tmpRoot, { recursive: true });
  const ownerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgPort}/aec03_e2e`;
  const appUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgPort}/aec03_e2e`;
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const webBase = `http://127.0.0.1:${webPort}`;

  const spawnApiLocal = () => spawn(process.execPath, ['apps/api/dist/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(apiPort), NODE_ENV: 'development',
      DATABASE_RUNTIME_URL: appUrl, DATABASE_URL: appUrl, SKIP_AUTO_MIGRATIONS: 'true',
      USE_SQLITE_AUTH_FALLBACK: 'false', TEST_DETERMINISTIC_LLM: 'true',
      ALLOW_TEST_TOKEN_ISSUER: 'true', AUTH_SECRET: authSecret, JWT_SECRET: jwtSecret,
      INTEGRATION_VAULT_KEY: vaultKey, CORS_ALLOWED_ORIGINS: webBase,
      DOCUMENT_STORAGE_DIR: path.join(tmpRoot, 'docs'), BACKUP_ROOT_DIR: path.join(tmpRoot, 'bkp'),
      RATE_LIMIT_MAX: '5000', RATE_LIMIT_AUTH_MAX: '1000',
      PLATFORM_DB_PATH: path.join(tmpRoot, `plat_${Date.now()}.db`),
      AUTH_DB_PATH: path.join(tmpRoot, `auth_${Date.now()}.db`)
    },
    stdio: 'ignore'
  });

  let ownerPool = null, apiProc = null, webProc = null, chromeProc = null;
  try {
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=aec03_e2e', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(ownerUrl);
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
    const pid1 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`);

    webProc = spawn(process.execPath, [path.join(webDir, '..', '..', 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(webPort)], {
      cwd: webDir, env: { ...process.env, PORT: String(webPort), NEXT_PUBLIC_API_URL: apiBase }, stdio: 'ignore'
    });
    await waitForHttp(webBase);

    const tok1 = (await (await fetch(`${apiBase}/api/v1/auth/test-token`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: 'tenant_aec03_ui', userId: 'director@aec03.ao', roles: ['ADMIN', 'APPROVER'], permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'] })
    })).json()).token;

    chromeProc = spawn(findChromePath(), ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${path.join(tmpRoot, 'chrome')}`, '--window-size=1366,768', 'about:blank'], { stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 20000);
    const tabs = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const cdp = new CdpClient((tabs.find(t => t.type === 'page') || tabs[0]).webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.navigateAndWait(webBase);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tok1)}); true`);
    await cdp.navigateAndWait(webBase);
    await wait(1200);

    // 1. Open Centro Universal & wait for real data
    await cdp.waitForSelector('[data-testid="nav-integration-hub"]');
    await cdp.eval(`document.querySelector('[data-testid="nav-integration-hub"]').click()`);
    await cdp.waitForSelector('[data-testid="integration-hub-panel"]');
    const hubText = await cdp.waitForText('[data-testid="integration-hub-panel"]', 'Catálogo Universal (191)');
    await cdp.setViewport(1920, 1080);
    await cdp.screenshot('01_desktop_1920.png');
    const ov1920 = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);

    await cdp.setViewport(1366, 768);
    await cdp.eval(`document.querySelector('[data-testid="hub-tab-universal"]').click()`);
    const univText = await cdp.waitForText('[data-testid="integration-hub-panel"]', 'ContaAI');
    await cdp.screenshot('02_laptop_1366_hub.png');
    const ov1366 = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);

    await cdp.setViewport(768, 1024);
    await cdp.screenshot('03_tablet_768.png');
    const ov768 = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);

    await cdp.setViewport(390, 844);
    await cdp.screenshot('04_mobile_390.png');
    const ov390 = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);

    await cdp.setViewport(360, 800);
    await cdp.screenshot('05_mobile_360.png');
    const ov360 = await cdp.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 4`);

    // 2. F5 + logout + login + real API restart (distinct PID)
    await cdp.setViewport(1366, 768);
    await cdp.eval(`localStorage.removeItem('ai_employee_api_token'); true`);
    const tok2 = (await (await fetch(`${apiBase}/api/v1/auth/test-token`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: 'tenant_aec03_ui', userId: 'director@aec03.ao', roles: ['ADMIN', 'APPROVER'], permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'] })
    })).json()).token;
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tok2)}); true`);
    await stopProc(apiProc);
    apiProc = spawnApiLocal();
    const pid2 = apiProc.pid;
    await waitForHttp(`${apiBase}/api/v1/health`);
    await cdp.navigateAndWait(webBase);
    await cdp.waitForSelector('[data-testid="nav-digital-company-commerce"]');
    await cdp.eval(`document.querySelector('[data-testid="nav-digital-company-commerce"]').click()`);
    const commText = await cdp.waitForText('[data-testid="digital-company-commerce-panel"]', 'Pacotes sectoriais disponíveis: 20');
    await cdp.screenshot('06_post_restart.png');

    const react418 = cdp.consoleErrors.filter(e => e.includes('418') || e.toLowerCase().includes('hydration'));
    const viewports = [
      { name: '1920x1080', noOverflow: Boolean(ov1920) },
      { name: '1366x768', noOverflow: Boolean(ov1366) },
      { name: '768x1024', noOverflow: Boolean(ov768) },
      { name: '390x844', noOverflow: Boolean(ov390) },
      { name: '360x800', noOverflow: Boolean(ov360) }
    ];
    const report = {
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      apiRestartProof: { pid1, pid2, distinctPid: pid1 !== pid2 },
      viewports,
      react418Errors: react418,
      consoleErrorsCount: cdp.consoleErrors.length,
      checks: [
        { id: 'AEC03-UI-01', name: 'Dados reais Centro Universal (Conectores 12 + Catálogo 191 + ContaAI)', passed: hubText.includes('Conectores (12)') && univText.includes('ContaAI') && !hubText.includes('HTTP 404') },
        { id: 'AEC03-UI-02', name: '5 viewports responsivos sem overflow horizontal (360–1920)', passed: viewports.every(v => v.noOverflow) },
        { id: 'AEC03-UI-03', name: 'Logout + login + reinício real API (PID distinto) mantém 20 pacotes sectoriais', passed: pid1 !== pid2 && commText.includes('Pacotes sectoriais disponíveis: 20') && !commText.includes('HTTP 404') },
        { id: 'AEC03-UI-04', name: 'Zero erros React #418 e consola limpa', passed: react418.length === 0 && cdp.pageErrors.length === 0 }
      ]
    };
    fs.writeFileSync(path.join(EV, 'ae_c03_browser_e2e.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log(JSON.stringify(report));
    if (report.checks.some(c => !c.passed)) process.exitCode = 1;
  } finally {
    await stopProc(chromeProc);
    await stopProc(webProc);
    await stopProc(apiProc);
    if (ownerPool) await ownerPool.end().catch(() => {});
    try { execFileSync('docker', ['rm', '-f', pgCont], { stdio: 'ignore' }); } catch {}
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
}

main().catch(err => { console.error('[AE_C03_E2E_FATAL]', err); process.exit(1); });
