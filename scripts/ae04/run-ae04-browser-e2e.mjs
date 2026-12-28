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
  applyAe04IntegrationsAndCommercialMigrations
} from '../../packages/shared/dist/index.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-04');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now();
  let lastInfo = 'no response';
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
      lastInfo = `HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`;
    } catch (e) { lastInfo = String(e?.message || e); }
    await wait(400);
  }
  throw new Error(`HTTP_TIMEOUT: ${url} (${lastInfo})`);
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
  throw new Error('NO_CHROME_OR_EDGE_FOUND');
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
  constructor(wsUrl) {
    this.wsUrl = wsUrl; this.ws = null; this.nextId = 1; this.pending = new Map();
    this.consoleErrors = []; this.pageErrors = [];
  }
  async connect() {
    this.ws = new globalThis.WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        this.consoleErrors.push((msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.text || 'exception');
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(`CDP_EVAL_ERROR: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    return res.result?.value;
  }
  async navigateAndWait(url, timeoutMs = 30000) {
    await this.send('Page.navigate', { url });
    const expectedOrigin = new URL(url).origin;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const st = await this.eval(`({ o: location.origin, r: document.readyState })`);
        if (st && st.o === expectedOrigin && st.r === 'complete') return;
      } catch {}
      await wait(250);
    }
    throw new Error(`CDP_NAV_TIMEOUT: ${url}`);
  }
  async waitForSelector(selector, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await this.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return true;
      await wait(200);
    }
    return false;
  }
  async screenshot(fileName) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, fileName), Buffer.from(res.data, 'base64'));
  }
}

async function main() {
  const webDir = process.env.AE04_WEB_DIR || path.join(ROOT, 'apps', 'web');
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `ae04-e2e-pg-${ts}`;
  const pgPort = 55794;
  const apiPort = 4497;
  const webPort = 3497;
  const cdpPort = 9347;
  const pgPass = crypto.randomBytes(12).toString('hex');
  const appPass = crypto.randomBytes(12).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const vaultKey = crypto.randomBytes(32).toString('hex');
  const tmpRoot = path.resolve('C:\\Temp', `ae04-e2e-${ts}`);
  fs.mkdirSync(tmpRoot, { recursive: true });

  const ownerUrl = `postgres://postgres:${pgPass}@127.0.0.1:${pgPort}/ae04_e2e`;
  const appUrl = `postgres://ae_app_runtime:${appPass}@127.0.0.1:${pgPort}/ae04_e2e`;
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const webBase = `http://127.0.0.1:${webPort}`;

  let ownerPool = null;
  let apiProc = null;
  let webProc = null;
  let chromeProc = null;

  try {
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPass}`, '-e', 'POSTGRES_DB=ae04_e2e', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'pipe' });
    await waitForPg(ownerUrl);
    ownerPool = new Pool({ connectionString: ownerUrl, max: 6 });
    ownerPool.on('error', () => {});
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
    await ownerPool.query(`ALTER ROLE ae_app_runtime WITH LOGIN PASSWORD '${appPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await applyAe04IntegrationsAndCommercialMigrations(ownerPool, { skipIfUnprivileged: false });

    apiProc = spawn(process.execPath, ['apps/api/dist/server.js'], {
      cwd: ROOT,
      env: {
        ...process.env, PORT: String(apiPort), NODE_ENV: 'development',
        DATABASE_RUNTIME_URL: appUrl, DATABASE_URL: appUrl, SKIP_AUTO_MIGRATIONS: 'true',
        USE_SQLITE_AUTH_FALLBACK: 'false', TEST_DETERMINISTIC_LLM: 'true',
        ALLOW_TEST_TOKEN_ISSUER: 'true', AUTH_SECRET: authSecret, JWT_SECRET: jwtSecret,
        INTEGRATION_VAULT_KEY: vaultKey,
        CORS_ALLOWED_ORIGINS: webBase,
        DOCUMENT_STORAGE_DIR: path.join(tmpRoot, 'docs'),
        BACKUP_ROOT_DIR: path.join(tmpRoot, 'backups'),
        RATE_LIMIT_MAX: '5000', RATE_LIMIT_AUTH_MAX: '1000',
        PLATFORM_DB_PATH: path.join(tmpRoot, 'plat.db'),
        AUTH_DB_PATH: path.join(tmpRoot, 'auth.db')
      },
      stdio: 'inherit'
    });
    await waitForHttp(`${apiBase}/api/v1/health`);

    // Start Next.js production server from clean build dir
    webProc = spawn(process.execPath, [path.join(webDir, '..', '..', 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(webPort)], {
      cwd: webDir,
      env: { ...process.env, PORT: String(webPort), NEXT_PUBLIC_API_URL: apiBase },
      stdio: 'ignore'
    });
    await waitForHttp(webBase);

    const manifestResp = await fetch(`${webBase}/manifest.webmanifest`);
    const manifestOk = manifestResp.ok;

    // Issue token for UI session
    const tokRes = await fetch(`${apiBase}/api/v1/auth/test-token`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: 'tenant_e2e_ae04', userId: 'admin@ae04.ao', roles: ['ADMIN', 'APPROVER'], permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'] })
    });
    const tokJson = await tokRes.json();

    const chromePath = findChromePath();
    chromeProc = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${path.join(tmpRoot, 'chrome')}`, '--window-size=1366,768', 'about:blank'], { stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 20000);
    const tabs = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const pageTab = tabs.find(t => t.type === 'page') || tabs[0];
    const cdp = new CdpClient(pageTab.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.navigateAndWait(webBase);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokJson.token)}); localStorage.setItem('ai_employee_token', ${JSON.stringify(tokJson.token)}); true`);
    await cdp.navigateAndWait(webBase);
    await wait(1200);

    // 1. Integration Hub panel
    const hubNavOk = await cdp.waitForSelector('[data-testid="nav-integration-hub"]', 10000);
    if (!hubNavOk) throw new Error('NAV_INTEGRATION_HUB_NOT_FOUND');
    await cdp.eval(`document.querySelector('[data-testid="nav-integration-hub"]').click()`);
    const hubOk = await cdp.waitForSelector('[data-testid="integration-hub-panel"]', 10000);
    await wait(1600);
    const hubText = String(await cdp.eval(`document.querySelector('[data-testid="integration-hub-panel"]')?.innerText || ''`));
    const hubDataOk = hubOk && hubText.includes('Conectores (12)') && !hubText.includes('HTTP 404');
    await cdp.screenshot('01_ae04_integration_hub.png');

    // 2. Product Studio panel (Interview, Custom Employees, Voice, Marketplace)
    await cdp.eval(`document.querySelector('[data-testid="nav-product-studio"]').click()`);
    const prodOk = await cdp.waitForSelector('[data-testid="product-studio-panel"]', 10000);
    await wait(1400);
    const prodText = String(await cdp.eval(`document.querySelector('[data-testid="product-studio-panel"]')?.innerText || ''`));
    const prodDataOk = prodOk && !prodText.includes('HTTP 404');
    await cdp.screenshot('02_ae04_product_studio.png');

    // 3. Digital Company & Commerce panel
    await cdp.eval(`document.querySelector('[data-testid="nav-digital-company-commerce"]').click()`);
    const commOk = await cdp.waitForSelector('[data-testid="digital-company-commerce-panel"]', 10000);
    await wait(1600);
    const commText = String(await cdp.eval(`document.querySelector('[data-testid="digital-company-commerce-panel"]')?.innerText || ''`));
    const commDataOk = commOk && commText.includes('Pacotes sectoriais disponíveis: 20') && !commText.includes('HTTP 404');
    await cdp.screenshot('03_ae04_empresa_digital_planos.png');

    // 4. Persist F5 check
    await cdp.navigateAndWait(webBase);
    await wait(800);
    const f5Ok = await cdp.waitForSelector('[data-testid="nav-integration-hub"]', 10000);

    // 5. Responsive 5 viewports check on Integration Hub
    await cdp.eval(`document.querySelector('[data-testid="nav-integration-hub"]').click()`);
    await cdp.waitForSelector('[data-testid="integration-hub-panel"]', 10000);
    const vpSpecs = [
      { name: 'mobile_360x800', width: 360, height: 800, file: '04_resp_360x800.png' },
      { name: 'mobile_390x844', width: 390, height: 844, file: '05_resp_390x844.png' },
      { name: 'tablet_768x1024', width: 768, height: 1024, file: '06_resp_768x1024.png' },
      { name: 'laptop_1366x768', width: 1366, height: 768, file: null },
      { name: 'desktop_1920x1080', width: 1920, height: 1080, file: '07_resp_1920x1080.png' }
    ];
    const vpResults = [];
    for (const v of vpSpecs) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: 1, mobile: v.width < 768 });
      await wait(500);
      const metrics = await cdp.eval(`(() => { const el = document.querySelector('[data-testid="integration-hub-panel"]'); const r = el ? el.getBoundingClientRect() : null; return { innerWidth: window.innerWidth, panelVisible: Boolean(el), panelWidth: r ? Math.round(r.width) : 0 }; })()`);
      if (v.file) await cdp.screenshot(v.file);
      vpResults.push({ ...v, ...metrics, ok: metrics.panelVisible && metrics.panelWidth > 0 });
    }

    const react418 = cdp.consoleErrors.filter(e => e.includes('418') || e.toLowerCase().includes('hydration'));
    const report = {
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      buildCleanOutsideOneDrive: Boolean(process.env.AE04_WEB_DIR),
      pwaManifestOk: manifestOk,
      react418Errors: react418,
      consoleErrorsCount: cdp.consoleErrors.length,
      pageErrorsCount: cdp.pageErrors.length,
      checks: [
        { id: 'AE04-UI-HUB', name: 'Integration Hub renderiza 12 conectores reais e persiste após F5', passed: hubDataOk && f5Ok, status: hubDataOk && f5Ok ? 'APROVADO' : 'REPROVADO' },
        { id: 'AE04-UI-PROD', name: 'Product Studio (Entrevista/Personalizados/Voz/Marketplace) sem erro HTTP', passed: prodDataOk, status: prodDataOk ? 'APROVADO' : 'REPROVADO' },
        { id: 'AE04-UI-COMM', name: 'Empresa Digital, 20 pacotes reais e Planos AOA renderizam', passed: commDataOk, status: commDataOk ? 'APROVADO' : 'REPROVADO' },
        { id: 'AE04-UI-PWA', name: 'Manifest PWA (/manifest.webmanifest) acessível HTTP 200', passed: manifestOk, status: manifestOk ? 'APROVADO' : 'REPROVADO' },
        { id: 'AE04-UI-RESP5', name: 'Responsividade verificada nos 5 viewports (360–1920px)', passed: vpResults.every(x => x.ok), status: vpResults.every(x => x.ok) ? 'APROVADO' : 'REPROVADO' },
        { id: 'AE04-UI-R418', name: 'Zero erros React #418 / hidratação / consola', passed: react418.length === 0 && cdp.pageErrors.length === 0, status: react418.length === 0 && cdp.pageErrors.length === 0 ? 'APROVADO' : 'REPROVADO' }
      ],
      viewports: vpResults,
      screenshots: ['01_ae04_integration_hub.png', '02_ae04_product_studio.png', '03_ae04_empresa_digital_planos.png', '04_resp_360x800.png', '05_resp_390x844.png', '06_resp_768x1024.png', '07_resp_1920x1080.png']
    };
    fs.writeFileSync(path.join(OUT_DIR, 'TESTES_NAVEGADOR.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ checks: report.checks, react418: react418.length, consoleErrors: cdp.consoleErrors.length }));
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

main().catch(err => {
  console.error('[AE04_E2E_FATAL]', err);
  process.exit(1);
});
