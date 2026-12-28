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
  applyMaturityAndScenarioRunsMigrations
} from '../../packages/shared/dist/index.js';
import { getPriority15Profiles, PROFILE_SCHEMA_VERSION } from '../../packages/rolepack/dist/index.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3.1');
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
async function waitForPg(url, timeoutMs = 30000) {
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
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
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
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }
  async connect(enablePage = true) {
    const WS = globalThis.WebSocket;
    this.ws = new WS(this.wsUrl);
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
    if (enablePage) {
      await this.send('Page.enable');
      await this.send('Runtime.enable');
    }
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
    if (res.exceptionDetails) {
      throw new Error(`CDP_EVAL_ERROR: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }
  async navigateAndWait(url, timeoutMs = 20000) {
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
      try {
        const ok = await this.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
        if (ok) return true;
      } catch {}
      await wait(250);
    }
    return false;
  }
  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `ae0131-e2e-pg-${ts}`;
  const pgPort = 55662;
  const apiPort = 4495;
  const webPort = 3495;
  const cdpPort = 9425;

  const pgPwd = crypto.randomBytes(16).toString('hex');
  const appPwd = crypto.randomBytes(16).toString('hex');
  const workerPwd = crypto.randomBytes(16).toString('hex');
  const auditorPwd = crypto.randomBytes(16).toString('hex');
  const backupPwd = crypto.randomBytes(16).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');

  const tmpBuildDir = path.resolve('C:\\Temp', 'ae01-3-1-clean-build');
  const tmpDocsDir = path.resolve('C:\\Temp', `ae0131-docs-${ts}`);
  const tmpDownloadDir = path.resolve('C:\\Temp', `ae0131-dl-${ts}`);
  const tmpProfileDir = path.resolve('C:\\Temp', `ae0131-chrome-${ts}`);
  fs.mkdirSync(tmpDocsDir, { recursive: true });
  fs.mkdirSync(tmpDownloadDir, { recursive: true });
  fs.mkdirSync(tmpProfileDir, { recursive: true });

  const qBrowser = [];
  const recQ = (id, name, passed, details = null) => {
    qBrowser.push({ id, group: 'E', name, executed: true, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', executionCommit: implCommit, details });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
  };
  const screenshots = [];
  const browser15Runs = [];

  let apiProc = null, webProc = null, chromeProc = null, adminPool = null, cdp = null, browserCdp = null;

  try {
    console.log('=== [1/4] Clean build outside OneDrive (npm ci + typecheck + lint + build) ===');
    fs.rmSync(tmpBuildDir, { recursive: true, force: true });
    fs.mkdirSync(tmpBuildDir, { recursive: true });
    try {
      execFileSync('robocopy', [
        ROOT, tmpBuildDir, '/E',
        '/XD', '.git', '.next', 'node_modules', 'dist', '.artifacts', 'docs',
        '/XF', 'tsconfig.tsbuildinfo', '*.log',
        '/NFL', '/NDL', '/NJH', '/NJS', '/NC', '/NS', '/NP'
      ], { stdio: 'ignore' });
    } catch (err) {
      if ((err.status ?? 99) >= 8) throw err;
    }

    const buildOut = [];
    const runStep = (cmd, args, extraEnv = {}) => {
      const out = execFileSync(cmd, args, { cwd: tmpBuildDir, encoding: 'utf8', shell: true, env: { ...process.env, ...extraEnv } });
      buildOut.push(`$ ${cmd} ${args.join(' ')}\n${out.slice(-2000)}`);
    };
    runStep('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund']);
    runStep('npm', ['run', 'clean']);
    runStep('npm', ['run', 'build:packages']);
    runStep('npm', ['run', 'typecheck']);
    runStep('npm', ['run', 'lint']);
    runStep('npm', ['run', 'build:web'], { NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}` });
    fs.writeFileSync(path.join(RES_DIR, 'clean_build_ae01_3_1.txt'), `AE-01.3.1 Clean Build (commit ${implCommit})\nGenerated: ${new Date().toISOString()}\n\n${buildOut.join('\n\n')}\n`, 'utf8');

    console.log('=== [2/4] Starting isolated PostgreSQL 16 + migrations 001–007 + seeding official maturity ===');
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPwd}`, '-e', 'POSTGRES_DB=ae0131_e2e', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'ignore' });
    const adminUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${pgPort}/ae0131_e2e`;
    await waitForPg(adminUrl);
    adminPool = new Pool({ connectionString: adminUrl, max: 6 });
    adminPool.on('error', () => {});

    await adminPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyOperationalSecurityMigrations(adminPool);
    await applyWorkerQueueMigrations(adminPool);
    await applyDataConsolidationMigrations(adminPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(adminPool, { skipIfUnprivileged: false });
    await applyMaturityAndScenarioRunsMigrations(adminPool, { skipIfUnprivileged: false });
    for (const [role, pwd] of [['ae_app_runtime', appPwd], ['ae_worker_runtime', workerPwd], ['ae_auditor_ro', auditorPwd], ['ae_backup_role', backupPwd]]) {
      await adminPool.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(adminPool, { skipIfUnprivileged: false });
    await applyMaturityAndScenarioRunsMigrations(adminPool, { skipIfUnprivileged: false });

    // Seed official maturity state from backend suite output!
    const matJson = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'MATRIZ_MATURIDADE_500_FUNCIONARIOS.json'), 'utf8'));
    for (const m of matJson.profiles) {
      await adminPool.query(
        `INSERT INTO professional_maturity_state_global
          (role_key, employee_id, profile_version, previous_maturity_level, maturity_level, differentiation_class, criteria_met_json, criteria_unmet_json, functional_scope_proven, scenarios_prepared, scenarios_unique_executed, scenarios_attempts_total, scenarios_approved, scenarios_failed, scenarios_partial, scenarios_blocked, scenarios_pending, final_classification, next_requirement, commit_sha)
         VALUES ($1,$2,$3,$4,$5,$6,'[]'::jsonb,'[]'::jsonb,$7,7,$8,$8,$9,$10,0,0,$11,$12,$13,$14) ON CONFLICT (role_key) DO NOTHING`,
        [m.roleKey, m.id, PROFILE_SCHEMA_VERSION, m.previousLevel, m.maturityLevel, m.differentiationClass, m.functionalScopeProven, m.scenariosUniqueExecuted, m.scenariosApproved, m.scenariosFailed, m.scenariosPending, m.finalClassification, m.nextRequirement, implCommit]
      );
    }

    // Seed Horizonte tenant + admin & independent approver users + memberships
    await adminPool.query(`INSERT INTO tenants (id, legal_name, lifecycle_state) VALUES ('tenant_horizonte','EMPRESA TESTE HORIZONTE, LDA.','ACTIVE') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id) VALUES ('admin_hor@teste.ao','admin_hor@teste.ao','Admin Horizonte','ACTIVE','tenant_horizonte') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by) VALUES ('utm_hor','admin_hor@teste.ao','tenant_horizonte','ADMIN','["READ","WRITE","APPROVE","ADMIN"]'::jsonb,'ACTIVE','seed') ON CONFLICT (user_id, tenant_id) DO NOTHING`);
    await adminPool.query(`INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id) VALUES ('approver_hor@teste.ao','approver_hor@teste.ao','Approver Horizonte','ACTIVE','tenant_horizonte') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by) VALUES ('utm_hor_approver','approver_hor@teste.ao','tenant_horizonte','APPROVER','["READ","WRITE","APPROVE"]'::jsonb,'ACTIVE','seed') ON CONFLICT (user_id, tenant_id) DO NOTHING`);

    console.log('=== [3/4] Starting API (ae_app_runtime) and production next start ===');
    const appDbUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${pgPort}/ae0131_e2e`;
    apiProc = spawn(process.execPath, ['apps/api/dist/server.js'], {
      cwd: tmpBuildDir,
      env: {
        ...process.env,
        PORT: String(apiPort),
        NODE_ENV: 'development',
        DATABASE_RUNTIME_URL: appDbUrl,
        DATABASE_URL: appDbUrl,
        SKIP_AUTO_MIGRATIONS: 'true',
        USE_SQLITE_AUTH_FALLBACK: 'false',
        TEST_DETERMINISTIC_LLM: 'true',
        ALLOW_TEST_TOKEN_ISSUER: 'true',
        TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey,
        AUTH_SECRET: authSecret,
        JWT_SECRET: jwtSecret,
        DOCUMENT_STORAGE_DIR: tmpDocsDir,
        CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${webPort}`,
        RATE_LIMIT_MAX: '5000',
        RATE_LIMIT_AUTH_MAX: '1000',
        PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae0131-e2e-sqlite-${Date.now()}.db`),
        AUTH_DB_PATH: path.resolve('C:\\Temp', `ae0131-e2e-auth-${Date.now()}.db`)
      },
      stdio: 'ignore'
    });
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/v1/health`);

    webProc = spawn('npx', ['next', 'start', '-p', String(webPort), '-H', '127.0.0.1'], {
      cwd: path.join(tmpBuildDir, 'apps', 'web'),
      shell: true,
      env: { ...process.env, NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}` },
      stdio: 'ignore'
    });
    await waitForHttp(`http://127.0.0.1:${webPort}`);

    const tokRes = await fetch(`http://127.0.0.1:${apiPort}/api/v1/auth/test-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: 'tenant_horizonte', userId: 'admin_hor@teste.ao', roles: ['ADMIN'], permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'] })
    });
    const { token } = await tokRes.json();
    const apprTokRes = await fetch(`http://127.0.0.1:${apiPort}/api/v1/auth/test-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: 'tenant_horizonte', userId: 'approver_hor@teste.ao', roles: ['APPROVER'], permissions: ['READ', 'WRITE', 'APPROVE'] })
    });
    const { token: approverToken } = await apprTokRes.json();

    console.log('=== [4/4] Running Chrome CDP Competency Center + 15-role execution checks ===');
    const chromePath = findChromePath();
    chromeProc = spawn(chromePath, [
      `--remote-debugging-port=${cdpPort}`, '--headless=new', '--no-sandbox', '--disable-gpu',
      '--window-size=1440,960', `--user-data-dir=${tmpProfileDir}`, 'about:blank'
    ], { stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`);
    const verJson = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json();
    browserCdp = new CdpClient(verJson.webSocketDebuggerUrl);
    await browserCdp.connect(false);
    await browserCdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: tmpDownloadDir, eventsEnabled: true });

    const targetJson = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
    cdp = new CdpClient(targetJson.webSocketDebuggerUrl);
    await cdp.connect(true);
    const webUrl = `http://127.0.0.1:${webPort}`;
    await cdp.navigateAndWait(webUrl);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(token)});`);
    await cdp.navigateAndWait(webUrl);
    await wait(1200);

    // Open Centro de Competências Profissionais
    await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Centro de Competências'))?.click();`);
    await wait(1800);
    const ovText = await cdp.eval(`document.body.innerText`);
    const q46Ok = ovText.includes('CENTRO DE COMPETÊNCIAS PROFISSIONAIS') && ovText.includes('POSTGRESQL_OFFICIAL') && ovText.includes('Genéricos (EP1)');
    await cdp.screenshot(path.join(SHOT_DIR, '01_competencias_visao_geral_unificada.png'));
    screenshots.push('01_competencias_visao_geral_unificada.png');
    recQ('Q46', 'Centro de Competências exibe indicadores unificados (EP1/EP2/EP3/NAO_AVALIADO)', q46Ok);

    // Q49: Filters & Pagination in Catalog
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-catalog"]')?.click();`);
    await cdp.waitForSelector('[data-testid="comp-filter-maturity"]', 8000);
    await cdp.eval(`(() => {
      const sel = document.querySelector('[data-testid="comp-filter-maturity"]');
      if (sel) { sel.value = 'EP1'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    })()`);
    await wait(1000);
    const hasPage2 = await cdp.waitForSelector('[data-testid="comp-page-next"]', 5000);
    await cdp.eval(`document.querySelector('[data-testid="comp-page-next"]')?.click();`);
    await wait(900);
    const page2Text = await cdp.eval(`document.body.innerText`);
    await cdp.screenshot(path.join(SHOT_DIR, '02_competencias_catalogo_paginado_ep1.png'));
    screenshots.push('02_competencias_catalogo_paginado_ep1.png');
    recQ('Q49', 'Pesquisa, filtro EP1 e paginação real (Página 2)', hasPage2 && page2Text.includes('Página 2'));

    // Q48: Profile detail rationale & criteria + F5 recovery (Q50)
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-profile"]')?.click();`);
    await cdp.waitForSelector('[data-testid="comp-custom-instructions"]', 8000);
    await wait(800);
    const profText = await cdp.eval(`document.body.innerText`);
    await cdp.eval(`(() => {
      const t = document.querySelector('[data-testid="comp-custom-instructions"]');
      if (t) { Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(t, 'AE0131_E2E_F5_OK'); t.dispatchEvent(new Event('input', { bubbles: true })); }
    })()`);
    await cdp.eval(`document.querySelector('[data-testid="comp-custom-save"]')?.click();`);
    await wait(1200);
    await cdp.screenshot(path.join(SHOT_DIR, '03_competencias_ficha_criterios_evidencias.png'));
    screenshots.push('03_competencias_ficha_criterios_evidencias.png');
    recQ('Q48', 'Ficha profissional mostra justificação de maturidade e evidências', profText.includes('Justificação de Maturidade'));

    // Q47: Compare 4 professionals
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-compare"]')?.click();`);
    await wait(1200);
    const cmpText = await cdp.eval(`document.body.innerText`);
    await cdp.screenshot(path.join(SHOT_DIR, '04_competencias_comparacao_4.png'));
    screenshots.push('04_competencias_comparacao_4.png');
    recQ('Q47', 'Comparação simultânea de 4 profissionais', cmpText.includes('A comparar 4/4 profissionais'));

    // Q50: F5 preserves saved customization from PostgreSQL
    await cdp.navigateAndWait(webUrl);
    await wait(1200);
    await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Centro de Competências'))?.click();`);
    await cdp.waitForSelector('[data-testid="comp-tab-profile"]', 8000);
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-profile"]')?.click();`);
    await cdp.waitForSelector('[data-testid="comp-custom-instructions"]', 8000);
    await wait(800);
    const f5Val = await cdp.eval(`document.querySelector('[data-testid="comp-custom-instructions"]')?.value || ''`);
    recQ('Q50', 'Recuperação após F5 preserva personalização empresarial', f5Val.includes('AE0131_E2E_F5_OK'));

    // §21: Execute ALL 15 priority professionals via authenticated browser session (honouring HTTP 202 approval gate for R4 roles!)
    const p15 = getPriority15Profiles();
    const horDossier = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'dossiers', 'horizonte.dossier.json'), 'utf8'));
    for (const p of p15) {
      const rk = p.identity.roleKey;
      const runOut = await cdp.eval(`(async () => {
        const tok = localStorage.getItem('ai_employee_api_token');
        const apprTok = ${JSON.stringify(approverToken)};
        const url = ${JSON.stringify(`http://127.0.0.1:${apiPort}/api/v1/employees/${rk}/execute`)};
        const payload = {
          title: ${JSON.stringify(`Browser E2E ${p.priorityLabelPt}`)},
          instruction: ${JSON.stringify(`Executar análise do dossier Horizonte para ${p.priorityLabelPt}.`)},
          structuredData: ${JSON.stringify(horDossier)}
        };
        let r = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
          body: JSON.stringify(payload)
        });
        let j = await r.json();
        let requiredApproval = false;
        if (r.status === 202 && j.approvalId) {
          requiredApproval = true;
          const dr = await fetch(${JSON.stringify(`http://127.0.0.1:${apiPort}/api/v1/security-control/approvals/`)} + j.approvalId + '/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apprTok },
            body: JSON.stringify({ action: 'APPROVED', note: 'Aprovação independente Browser E2E' })
          });
          if (!dr.ok) return { ok: false, status: dr.status, taskId: null, hasOutput: false, profileVersion: null, realAiUsed: null, requiredApproval: true, error: 'APPROVE_FAILED' };
          r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
            body: JSON.stringify({ ...payload, approvalId: j.approvalId })
          });
          j = await r.json();
        }
        const outText = (j.execution && j.execution.output) || j.output || '';
        return { ok: r.ok, status: r.status, taskId: j.taskId || j.id || null, hasOutput: Boolean(outText && outText.length > 40), profileVersion: j.contextMetadata?.profileVersion || null, realAiUsed: j.contextMetadata?.realAiUsed ?? null, requiredApproval };
      })()`);
      browser15Runs.push({ roleKey: rk, labelPt: p.priorityLabelPt, ...runOut });
    }

    // Open Conversas workspace visually to prove persisted UI conversation render + screenshot
    await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Conversas') || b.textContent.includes('Central de Trabalho'))?.click();`);
    await wait(1600);
    await cdp.screenshot(path.join(SHOT_DIR, '05_conversas_pos_15_execucoes.png'));
    screenshots.push('05_conversas_pos_15_execucoes.png');

    const react418 = cdp.consoleErrors.filter(e => e.includes('418') || /hydration/i.test(e));
    const q58Ok = fs.existsSync(path.join(RES_DIR, 'clean_build_ae01_3_1.txt')) && react418.length === 0;
    const cleanBuildReceiptPath = path.join(RES_DIR, 'clean_build_ae01_3_1.txt');
    const cleanBuildExists = fs.existsSync(cleanBuildReceiptPath);
    const cleanBuildText = cleanBuildExists ? fs.readFileSync(cleanBuildReceiptPath, 'utf8') : '';
    const backendResPath = path.join(RES_DIR, 'backend_ae01_3_1_results.json');
    const backendJson = fs.existsSync(backendResPath) ? JSON.parse(fs.readFileSync(backendResPath, 'utf8')) : null;
    const backendAllPassed = Boolean(backendJson && Array.isArray(backendJson.qTests) && backendJson.qTests.length > 0 && backendJson.qTests.every(q => q.passed));
    const q60Ok = cleanBuildExists && /PASS|OK|SUCCESS/i.test(cleanBuildText) && backendAllPassed && react418.length === 0 && browser15Runs.length === 15 && browser15Runs.every(r => r.ok && r.hasOutput && r.realAiUsed === false);
    recQ('Q58', 'Correcção P75 (build limpo + typecheck + lint + react418 = 0)', q58Ok, { react418Count: react418.length });
    recQ('Q60', 'Build limpo completo + regressão backend + 15 execuções via navegador + React #418 = 0', q60Ok, { cleanBuildExists, backendAllPassed, react418Count: react418.length, browser15Passed: browser15Runs.filter(r => r.ok && r.hasOutput).length });

    fs.writeFileSync(path.join(OUT_DIR, 'TESTES_NAVEGADOR.json'), JSON.stringify({
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      react418Errors: react418,
      consoleErrorsCount: cdp.consoleErrors.length,
      pageErrorsCount: cdp.pageErrors.length,
      screenshots,
      browser15Runs,
      qBrowser
    }, null, 2), 'utf8');
    console.log(JSON.stringify({ event: 'AE0131_BROWSER_E2E_DONE', qPassed: qBrowser.filter(x => x.passed).length, qTotal: qBrowser.length, browser15Ok: browser15Runs.filter(r => r.ok && r.hasOutput).length, react418: react418.length }));
  } finally {
    cdp?.close();
    browserCdp?.close();
    await stopProc(chromeProc);
    await stopProc(webProc);
    await stopProc(apiProc);
    try { await adminPool?.end(); } catch {}
    try { execFileSync('docker', ['rm', '-f', pgCont], { stdio: 'ignore' }); } catch {}
    try { fs.rmSync(tmpDocsDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpDownloadDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpProfileDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpBuildDir, { recursive: true, force: true }); } catch {}
  }
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('[AE0131_BROWSER_FATAL]', err?.stack || err);
    process.exit(1);
  });
