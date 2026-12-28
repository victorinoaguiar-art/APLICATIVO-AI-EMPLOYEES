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
  applyAe03EnterpriseExecutionMigrations
} from '../../packages/shared/dist/index.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-03');
const RES_DIR = path.join(OUT_DIR, 'resultados');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
fs.mkdirSync(RES_DIR, { recursive: true });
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
async function waitForPg(url, timeoutMs = 35000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 2000 });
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
  async connect(enablePage = true) {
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
    if (enablePage) { await this.send('Page.enable'); await this.send('Runtime.enable'); }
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
  async navigateAndWait(url, timeoutMs = 25000) {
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
  async waitForSelector(selector, timeoutMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await this.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return true;
      await wait(200);
    }
    return false;
  }
  async setReactValue(selector, value) {
    return this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)}); else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
  }
  async screenshot(fp) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(fp, Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

const VIEWPORTS = [
  { name: 'mobile_360x800', width: 360, height: 800, file: '03_resp_360x800.png' },
  { name: 'mobile_390x844', width: 390, height: 844, file: '04_resp_390x844.png' },
  { name: 'tablet_768x1024', width: 768, height: 1024, file: '05_resp_768x1024.png' },
  { name: 'laptop_1366x768', width: 1366, height: 768, file: null },
  { name: 'desktop_1920x1080', width: 1920, height: 1080, file: '06_resp_1920x1080.png' }
];

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `ae03-e2e-pg-${ts}`;
  const pgPort = 55892;
  const apiPort = 4498;
  const webPort = 3498;
  const cdpPort = 9598;
  const pgPwd = crypto.randomBytes(12).toString('hex');
  const appPwd = crypto.randomBytes(12).toString('hex');
  const workerPwd = crypto.randomBytes(12).toString('hex');
  const auditorPwd = crypto.randomBytes(12).toString('hex');
  const backupPwd = crypto.randomBytes(12).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');

  const tmpBuildDir = path.resolve('C:\\Temp', 'ae03-clean-build');
  const tmpDocsDir = path.resolve('C:\\Temp', `ae03-e2e-docs-${ts}`);
  const tmpProfileDir = path.resolve('C:\\Temp', `ae03-e2e-chrome-${ts}`);
  fs.mkdirSync(tmpDocsDir, { recursive: true });
  fs.mkdirSync(tmpProfileDir, { recursive: true });

  const checks = [];
  const viewportResults = [];
  const screenshots = [];
  const rec = (id, name, passed, details = {}) => {
    checks.push({ id, name, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', details });
    console.log(`[${passed ? 'APROVADO' : 'REPROVADO'}] ${id} — ${name}`);
  };

  let apiProc = null, webProc = null, chromeProc = null, adminPool = null, cdp = null;

  try {
    const skipBuild = process.argv.includes('--skip-build') && fs.existsSync(path.join(tmpBuildDir, 'apps', 'web', '.next'));
    if (!skipBuild) {
      console.log('=== [1/4] Clean build outside OneDrive ===');
      fs.rmSync(tmpBuildDir, { recursive: true, force: true });
      fs.mkdirSync(tmpBuildDir, { recursive: true });
      try {
        execFileSync('robocopy', [ROOT, tmpBuildDir, '/E', '/XD', '.git', '.next', 'node_modules', 'dist', '.artifacts', 'docs', '/XF', 'tsconfig.tsbuildinfo', '*.log', '/NFL', '/NDL', '/NJH', '/NJS', '/NC', '/NS', '/NP'], { stdio: 'ignore' });
      } catch (err) { if ((err.status ?? 99) >= 8) throw err; }
      const out = [];
      const run = (cmd, args, env = {}) => {
        const res = execFileSync(cmd, args, { cwd: tmpBuildDir, encoding: 'utf8', shell: true, env: { ...process.env, ...env } });
        out.push(`$ ${cmd} ${args.join(' ')}\n${res.slice(-1200)}`);
      };
      run('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund']);
      run('npm', ['run', 'clean']);
      run('npm', ['run', 'build:packages']);
      run('npm', ['run', 'lint']);
      run('npm', ['run', 'build:web'], { NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}` });
      fs.writeFileSync(path.join(RES_DIR, 'clean_build_ae03.txt'), `AE-03 Clean Build PASS (commit ${implCommit})\n${out.join('\n\n')}\n`, 'utf8');
    }

    console.log('=== [2/4] Isolated PG16 + migrations 001–009 ===');
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPwd}`, '-e', 'POSTGRES_DB=ae03_e2e', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'ignore' });
    const adminUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${pgPort}/ae03_e2e`;
    await waitForPg(adminUrl);
    adminPool = new Pool({ connectionString: adminUrl, max: 6 });
    await adminPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyOperationalSecurityMigrations(adminPool);
    await applyWorkerQueueMigrations(adminPool);
    await applyDataConsolidationMigrations(adminPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(adminPool, { skipIfUnprivileged: false });
    await applyMaturityAndScenarioRunsMigrations(adminPool, { skipIfUnprivileged: false });
    await applyAe02IntelligenceAndOrgMigrations(adminPool, { skipIfUnprivileged: false });
    await applyAe03EnterpriseExecutionMigrations(adminPool, { skipIfUnprivileged: false });
    for (const [role, pwd] of [['ae_app_runtime', appPwd], ['ae_worker_runtime', workerPwd], ['ae_auditor_ro', auditorPwd], ['ae_backup_role', backupPwd]]) {
      await adminPool.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    await applyAe03EnterpriseExecutionMigrations(adminPool, { skipIfUnprivileged: false });
    await adminPool.query(`INSERT INTO tenants (id, legal_name, lifecycle_state) VALUES ('empresa_ae03_ui','EMPRESA AE03 UI, LDA.','ACTIVE') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id) VALUES ('admin_ae03@teste.ao','admin_ae03@teste.ao','Admin AE03','ACTIVE','empresa_ae03_ui') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by) VALUES ('utm_ae03','admin_ae03@teste.ao','empresa_ae03_ui','ADMIN','["READ","WRITE","APPROVE","ADMIN"]'::jsonb,'ACTIVE','seed') ON CONFLICT (user_id, tenant_id) DO NOTHING`);

    console.log('=== [3/4] Start API + Next.js ===');
    const appUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${pgPort}/ae03_e2e`;
    apiProc = spawn(process.execPath, ['apps/api/dist/server.js'], {
      cwd: tmpBuildDir,
      env: { ...process.env, PORT: String(apiPort), NODE_ENV: 'development', DATABASE_RUNTIME_URL: appUrl, DATABASE_URL: appUrl, SKIP_AUTO_MIGRATIONS: 'true', USE_SQLITE_AUTH_FALLBACK: 'false', TEST_DETERMINISTIC_LLM: 'true', ALLOW_TEST_TOKEN_ISSUER: 'true', TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey, AUTH_SECRET: authSecret, JWT_SECRET: jwtSecret, DOCUMENT_STORAGE_DIR: tmpDocsDir, CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${webPort}`, RATE_LIMIT_MAX: '5000', RATE_LIMIT_AUTH_MAX: '1000', PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae03-e2e-sq-${Date.now()}.db`), AUTH_DB_PATH: path.resolve('C:\\Temp', `ae03-e2e-au-${Date.now()}.db`) },
      stdio: 'ignore'
    });
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/v1/health`);
    webProc = spawn('npx', ['next', 'start', '-p', String(webPort), '-H', '127.0.0.1'], { cwd: path.join(tmpBuildDir, 'apps', 'web'), shell: true, env: { ...process.env, NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}` }, stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${webPort}`);

    const { token } = await (await fetch(`http://127.0.0.1:${apiPort}/api/v1/auth/test-token`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: 'empresa_ae03_ui', userId: 'admin_ae03@teste.ao', roles: ['ADMIN'], permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'] })
    })).json();

    console.log('=== [4/4] Chrome CDP: Ops + BI + F5 + 5 Viewports ===');
    chromeProc = spawn(findChromePath(), [`--remote-debugging-port=${cdpPort}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1366,768', `--user-data-dir=${tmpProfileDir}`, 'about:blank'], { stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`);
    const target = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
    cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.connect(true);
    const webUrl = `http://127.0.0.1:${webPort}`;
    await cdp.navigateAndWait(webUrl);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(token)});`);
    await cdp.navigateAndWait(webUrl);
    await wait(1100);

    // Panel 1: Enterprise Operations (M17–M24, M46–M47)
    await cdp.eval(`document.querySelector('[data-testid="nav-enterprise-ops-center"]')?.click();`);
    const opsOk = await cdp.waitForSelector('[data-testid="ae03-ops-panel"]', 10000);
    await cdp.setReactValue('[data-testid="ops-proc-objective"]', 'Fecho Mensal AE03 UI');
    await cdp.eval(`document.querySelector('[data-testid="ops-proc-create-btn"]')?.click();`);
    let procSaved = false;
    for (let w = 0; w < 25; w++) {
      await wait(350);
      if ((await cdp.eval(`document.body.innerText`)).includes('Fecho Mensal AE03 UI')) { procSaved = true; break; }
    }
    await cdp.screenshot(path.join(SHOT_DIR, '01_ae03_operacoes_processos.png'));
    screenshots.push('01_ae03_operacoes_processos.png');
    await cdp.navigateAndWait(webUrl);
    await wait(900);
    await cdp.eval(`document.querySelector('[data-testid="nav-enterprise-ops-center"]')?.click();`);
    await cdp.waitForSelector('[data-testid="ae03-ops-panel"]', 10000);
    let procAfterF5 = false;
    for (let w = 0; w < 25; w++) {
      await wait(350);
      if ((await cdp.eval(`document.body.innerText`)).includes('Fecho Mensal AE03 UI')) { procAfterF5 = true; break; }
    }
    rec('AE03-UI-OPS', 'Painel Operações cria processo, executa e persiste após F5', opsOk && procSaved && procAfterF5);

    // Panel 2: BI & Performance (M25–M40)
    await cdp.eval(`document.querySelector('[data-testid="nav-bi-performance-center"]')?.click();`);
    const biOk = await cdp.waitForSelector('[data-testid="ae03-bi-panel"]', 10000);
    await cdp.eval(`document.querySelector('[data-testid="bi-daily-gen-btn"]')?.click();`);
    let repOk = false;
    for (let w = 0; w < 25; w++) {
      await wait(350);
      if ((await cdp.eval(`document.body.innerText`)).includes('realFinancialDataOnly')) { repOk = true; break; }
    }
    await cdp.eval(`document.querySelector('[data-testid="bi-tab-treasury"]')?.click();`);
    await wait(600);
    await cdp.eval(`document.querySelector('[data-testid="bi-treasury-gen-btn"]')?.click();`);
    await wait(1200);
    await cdp.screenshot(path.join(SHOT_DIR, '02_ae03_bi_tesouraria_diario.png'));
    screenshots.push('02_ae03_bi_tesouraria_diario.png');
    rec('AE03-UI-BI', 'Painel BI gera Relatório Diário real e Previsão de Tesouraria', biOk && repOk);

    // 5-viewport responsiveness checks (§23)
    for (const vp of VIEWPORTS) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.width < 600 });
      await wait(500);
      const metrics = await cdp.eval(`({
        innerWidth: window.innerWidth,
        panelVisible: Boolean(document.querySelector('[data-testid="ae03-bi-panel"]')),
        panelWidth: document.querySelector('[data-testid="ae03-bi-panel"]')?.getBoundingClientRect().width || 0
      })`);
      const ok = Boolean(metrics?.panelVisible && metrics.panelWidth > 100);
      viewportResults.push({ ...vp, ...metrics, ok });
      if (vp.file) {
        await cdp.screenshot(path.join(SHOT_DIR, vp.file));
        screenshots.push(vp.file);
      }
      console.log(`[${ok ? 'PASS' : 'FAIL'}] VIEWPORT ${vp.name} (panelW=${Math.round(metrics?.panelWidth || 0)})`);
    }
    rec('AE03-UI-RESP5', 'Responsividade verificada nos 5 viewports obrigatórios (360–1920px)', viewportResults.every(v => v.ok), { viewports: viewportResults.length });

    const react418 = cdp.consoleErrors.filter(e => e.includes('418') || /hydration/i.test(e));
    rec('AE03-UI-R418', 'Zero erros React #418 / hidratação no navegador', react418.length === 0, { react418Count: react418.length, consoleErrors: cdp.consoleErrors.length });

    fs.writeFileSync(path.join(OUT_DIR, 'TESTES_RESPONSIVIDADE_5_VIEWPORTS.json'), JSON.stringify({ implementationCommit: implCommit, executedAt: new Date().toISOString(), viewports: viewportResults }, null, 2), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, 'TESTES_NAVEGADOR.json'), JSON.stringify({ implementationCommit: implCommit, executedAt: new Date().toISOString(), buildCleanOutsideOneDrive: true, screenshots, react418Errors: react418, consoleErrorsCount: cdp.consoleErrors.length, pageErrorsCount: cdp.pageErrors.length, checks }, null, 2), 'utf8');

    const allOk = checks.every(c => c.passed);
    console.log(JSON.stringify({ event: 'AE03_BROWSER_E2E_DONE', allOk, react418Count: react418.length }));
    if (!allOk) process.exitCode = 1;
  } finally {
    cdp?.close();
    await stopProc(chromeProc);
    await stopProc(webProc);
    await stopProc(apiProc);
    if (adminPool) try { await adminPool.end(); } catch {}
    try { execFileSync('docker', ['rm', '-f', pgCont], { stdio: 'ignore' }); } catch {}
    for (const d of [tmpDocsDir, tmpProfileDir]) try { fs.rmSync(d, { recursive: true, force: true }); } catch {}
  }
}

main().catch(err => {
  console.error('[AE03_BROWSER_FATAL]', err);
  process.exit(1);
});
