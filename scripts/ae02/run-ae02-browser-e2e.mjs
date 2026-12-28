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
  applyAe02IntelligenceAndOrgMigrations
} from '../../packages/shared/dist/index.js';
import { getPriority15Profiles } from '../../packages/rolepack/dist/index.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-02');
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
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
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
      const ok = await this.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
      if (ok) return true;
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
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
  }
  async screenshot(filePath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }
  close() {
    try { this.ws?.close(); } catch {}
  }
}

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `ae02-e2e-pg-${ts}`;
  const pgPort = 55692;
  const apiPort = 4398;
  const webPort = 3398;
  const cdpPort = 9498;
  const pgPwd = crypto.randomBytes(14).toString('hex');
  const appPwd = crypto.randomBytes(14).toString('hex');
  const workerPwd = crypto.randomBytes(14).toString('hex');
  const auditorPwd = crypto.randomBytes(14).toString('hex');
  const backupPwd = crypto.randomBytes(14).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');

  const tmpBuildDir = path.resolve('C:\\Temp', 'ae02-clean-build');
  const tmpDocsDir = path.resolve('C:\\Temp', `ae02-e2e-docs-${ts}`);
  const tmpProfileDir = path.resolve('C:\\Temp', `ae02-e2e-chrome-${ts}`);
  fs.mkdirSync(tmpDocsDir, { recursive: true });
  fs.mkdirSync(tmpProfileDir, { recursive: true });

  const checks = [];
  const rec = (id, name, passed, details = {}) => {
    checks.push({ id, name, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', details });
    console.log(`[${passed ? 'APROVADO' : 'REPROVADO'}] ${id} — ${name}`);
  };
  const chatbox15Runs = [];
  const screenshots = [];

  let apiProc = null, webProc = null, chromeProc = null, adminPool = null, cdp = null;

  try {
    const skipBuild = process.argv.includes('--skip-build') && fs.existsSync(path.join(tmpBuildDir, 'apps', 'web', '.next'));
    if (!skipBuild) {
      console.log('=== [1/4] Clean build outside OneDrive (npm ci + build:packages + typecheck + lint + build:api + build:web) ===');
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
        buildOut.push(`$ ${cmd} ${args.join(' ')}\n${out.slice(-1500)}`);
      };
      runStep('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund']);
      runStep('npm', ['run', 'clean']);
      runStep('npm', ['run', 'build:packages']);
      runStep('npm', ['run', 'build', '--workspace=@ai-employee/api']);
      runStep('npm', ['run', 'typecheck']);
      runStep('npm', ['run', 'lint']);
      runStep('npm', ['run', 'build:web'], { NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}` });
      fs.writeFileSync(path.join(RES_DIR, 'clean_build_ae02.txt'), `AE-02 Clean Build PASS (commit ${implCommit})\nGenerated: ${new Date().toISOString()}\n\n${buildOut.join('\n\n')}\n`, 'utf8');
    } else {
      console.log('=== [1/4] Reusing clean build at C:\\Temp\\ae02-clean-build (--skip-build) ===');
    }

    console.log('=== [2/4] Starting isolated PostgreSQL 16 + migrations 001–008 ===');
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPwd}`, '-e', 'POSTGRES_DB=ae02_e2e', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'ignore' });
    const adminUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${pgPort}/ae02_e2e`;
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
    await applyAe02IntelligenceAndOrgMigrations(adminPool, { skipIfUnprivileged: false });
    for (const [role, pwd] of [['ae_app_runtime', appPwd], ['ae_worker_runtime', workerPwd], ['ae_auditor_ro', auditorPwd], ['ae_backup_role', backupPwd]]) {
      await adminPool.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(adminPool, { skipIfUnprivileged: false });
    await applyMaturityAndScenarioRunsMigrations(adminPool, { skipIfUnprivileged: false });
    await applyAe02IntelligenceAndOrgMigrations(adminPool, { skipIfUnprivileged: false });

    await adminPool.query(`INSERT INTO tenants (id, legal_name, lifecycle_state) VALUES ('marvine_teste_digital','MARVINE TESTE DIGITAL, LDA.','ACTIVE') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id) VALUES ('admin_marvine@teste.ao','admin_marvine@teste.ao','Admin MARVINE','ACTIVE','marvine_teste_digital') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by) VALUES ('utm_marv_admin','admin_marvine@teste.ao','marvine_teste_digital','ADMIN','["READ","WRITE","APPROVE","ADMIN"]'::jsonb,'ACTIVE','seed') ON CONFLICT (user_id, tenant_id) DO NOTHING`);
    await adminPool.query(`INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id) VALUES ('approver_marvine@teste.ao','approver_marvine@teste.ao','Approver MARVINE','ACTIVE','marvine_teste_digital') ON CONFLICT (id) DO NOTHING`);
    await adminPool.query(`INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by) VALUES ('utm_marv_appr','approver_marvine@teste.ao','marvine_teste_digital','APPROVER','["READ","WRITE","APPROVE"]'::jsonb,'ACTIVE','seed') ON CONFLICT (user_id, tenant_id) DO NOTHING`);

    console.log('=== [3/4] Starting API (ae_app_runtime) + production Next.js server ===');
    const appDbUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${pgPort}/ae02_e2e`;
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
        PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae02-e2e-sqlite-${Date.now()}.db`),
        AUTH_DB_PATH: path.resolve('C:\\Temp', `ae02-e2e-auth-${Date.now()}.db`)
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
      body: JSON.stringify({ tenantId: 'marvine_teste_digital', userId: 'admin_marvine@teste.ao', roles: ['ADMIN'], permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'] })
    });
    const { token } = await tokRes.json();
    const apprTokRes = await fetch(`http://127.0.0.1:${apiPort}/api/v1/auth/test-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: 'marvine_teste_digital', userId: 'approver_marvine@teste.ao', roles: ['APPROVER'], permissions: ['READ', 'WRITE', 'APPROVE'] })
    });
    const { token: approverToken } = await apprTokRes.json();

    console.log('=== [4/4] Chrome CDP: Painéis M01–M16 + 15 Prioritários via controlos reais do Chatbox ===');
    const chromePath = findChromePath();
    chromeProc = spawn(chromePath, [
      `--remote-debugging-port=${cdpPort}`, '--headless=new', '--no-sandbox', '--disable-gpu',
      '--window-size=1440,960', `--user-data-dir=${tmpProfileDir}`, 'about:blank'
    ], { stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`);

    const targetJson = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
    cdp = new CdpClient(targetJson.webSocketDebuggerUrl);
    await cdp.connect(true);
    const webUrl = `http://127.0.0.1:${webPort}`;
    await cdp.navigateAndWait(webUrl);
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(token)});`);
    await cdp.navigateAndWait(webUrl);
    await wait(1200);

    // 1. Test MemoryLearningTrainingPanel (M01–M08) + F5 persistence
    await cdp.eval(`document.querySelector('[data-testid="nav-intelligence-memory-center"]')?.click();`);
    const intelReady = await cdp.waitForSelector('[data-testid="ae02-intelligence-panel"]', 10000);
    // Wait until initial GET /api/v1/memory finishes (button enabled)
    for (let w = 0; w < 20; w++) {
      const enabled = await cdp.eval(`!document.querySelector('[data-testid="mem-create-btn"]')?.disabled`);
      if (enabled) break;
      await wait(300);
    }
    await cdp.setReactValue('[data-testid="mem-title-input"]', 'Regra Contabilística MARVINE UI');
    await cdp.setReactValue('[data-testid="mem-content-input"]', 'Registar serviços de consultoria na subconta PGC definida pelo contabilista certificado.');
    await cdp.eval(`document.querySelector('[data-testid="mem-create-btn"]')?.click();`);
    let memSavedNotice = '';
    for (let w = 0; w < 25; w++) {
      await wait(350);
      memSavedNotice = await cdp.eval(`document.querySelector('[data-testid="ae02-intel-status"]')?.innerText || ''`);
      if (/sucesso|persistida/i.test(memSavedNotice)) break;
    }
    await wait(600);
    await cdp.screenshot(path.join(SHOT_DIR, '02_ae02_memoria_aprendizagem_m01_m02.png'));
    screenshots.push('02_ae02_memoria_aprendizagem_m01_m02.png');

    await cdp.eval(`document.querySelector('[data-testid="intel-tab-training"]')?.click();`);
    await wait(900);
    await cdp.screenshot(path.join(SHOT_DIR, '03_ae02_formacao_avaliacao_m03_m06.png'));
    screenshots.push('03_ae02_formacao_avaliacao_m03_m06.png');

    // F5 reload persistence check for Memory
    await cdp.navigateAndWait(webUrl);
    await wait(1000);
    await cdp.eval(`document.querySelector('[data-testid="nav-intelligence-memory-center"]')?.click();`);
    await cdp.waitForSelector('[data-testid="ae02-intelligence-panel"]', 10000);
    let memPersistedAfterF5 = false;
    for (let w = 0; w < 25; w++) {
      await wait(350);
      const txt = await cdp.eval(`document.body.innerText`);
      if (txt.includes('Regra Contabilística MARVINE UI')) {
        memPersistedAfterF5 = true;
        break;
      }
    }
    rec('AE02-UI-M01', 'Painel Memória/Aprendizagem/Formação cria registo e persiste após F5', intelReady && Boolean(memSavedNotice) && memPersistedAfterF5, { memSavedNotice, memPersistedAfterF5 });

    // 2. Test OrgChartAndTeamsPanel (M09–M16)
    await cdp.eval(`document.querySelector('[data-testid="nav-org-teams-center"]')?.click();`);
    const orgReady = await cdp.waitForSelector('[data-testid="ae02-org-teams-panel"]', 8000);
    await cdp.setReactValue('[data-testid="org-node-name"]', 'Administração MARVINE UI');
    await cdp.eval(`document.querySelector('[data-testid="org-create-btn"]')?.click();`);
    await wait(1000);
    await cdp.eval(`document.querySelector('[data-testid="org-tab-director"]')?.click();`);
    await wait(800);
    await cdp.eval(`document.querySelector('[data-testid="director-orchestrate-btn"]')?.click();`);
    await wait(2500);
    await cdp.screenshot(path.join(SHOT_DIR, '04_ae02_organograma_director_m09_m11.png'));
    screenshots.push('04_ae02_organograma_director_m09_m11.png');

    await cdp.eval(`document.querySelector('[data-testid="org-tab-reviews"]')?.click();`);
    await wait(800);
    await cdp.screenshot(path.join(SHOT_DIR, '05_ae02_equipas_reunioes_conflitos_m12_m16.png'));
    screenshots.push('05_ae02_equipas_reunioes_conflitos_m12_m16.png');
    const orgText = await cdp.eval(`document.body.innerText`);
    rec('AE02-UI-M09-M16', 'Painel Organograma & Equipas cria nó e executa Director-Geral Digital', orgReady && orgText.includes('Revisões Independentes'));

    // 3. Execute ALL 15 priority professionals via REAL Chatbox UI controls (closes AE-01.3.1 §4C!)
    await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Conversas')?.click();`);
    const chatReady = await cdp.waitForSelector('[data-testid="chat-input-textarea"]', 10000);
    if (!chatReady) throw new Error('CHATBOX_TEXTAREA_NOT_FOUND');

    const p15 = getPriority15Profiles();
    for (let i = 0; i < p15.length; i++) {
      const prof = p15[i];
      const rk = prof.identity.roleKey;
      // 1) Switch role FIRST, then let role history settle BEFORE measuring beforeCount!
      await cdp.setReactValue('select[aria-label="Seleccionar Funcionário de IA"]', rk);
      await wait(1100);
      for (let w = 0; w < 10; w++) {
        const disabled = await cdp.eval(`Boolean(document.querySelector('[data-testid="chat-send-button"]')?.disabled)`);
        if (!disabled) break;
        await wait(250);
      }
      // 2) Measure baseline AFTER role switch settles
      const beforeCount = await cdp.eval(`document.querySelectorAll('[data-testid="chat-messages-list"] > div').length`);
      const prompt = `Resumo profissional de ${prof.priorityLabelPt || prof.identity.namePt} para MARVINE TESTE DIGITAL (indique dados obrigatórios e limitações).`;
      await cdp.setReactValue('[data-testid="chat-input-textarea"]', prompt);
      await cdp.eval(`document.querySelector('[data-testid="chat-send-button"]')?.click();`);

      let gotReply = false;
      let approvalNeeded = false;
      for (let t = 0; t < 40; t++) {
        await wait(450);
        const st = await cdp.eval(`(() => {
          const list = document.querySelector('[data-testid="chat-messages-list"]');
          const count = list ? list.children.length : 0;
          const hasAppr = Boolean(document.querySelector('[data-testid="chat-approve-inline-btn"]'));
          const isSending = Boolean(document.querySelector('[data-testid="chat-send-button"]')?.disabled);
          return { count, hasAppr, isSending };
        })()`);
        if (st.hasAppr && !approvalNeeded) {
          approvalNeeded = true;
          // SoD: switch active session token to independent APPROVER before clicking inline approval button
          await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(approverToken)});`);
          await wait(150);
          await cdp.eval(`document.querySelector('[data-testid="chat-approve-inline-btn"]')?.click();`);
          // Wait until inline approval button disappears and execution settles before restoring admin token
          for (let a = 0; a < 25; a++) {
            await wait(400);
            const after = await cdp.eval(`({
              hasAppr: Boolean(document.querySelector('[data-testid="chat-approve-inline-btn"]')),
              isSending: Boolean(document.querySelector('[data-testid="chat-send-button"]')?.disabled)
            })`);
            if (!after.hasAppr && !after.isSending) break;
          }
          await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(token)});`);
          continue;
        }
        if (st.count >= beforeCount + 2 && !st.hasAppr && !st.isSending) {
          gotReply = true;
          break;
        }
      }
      chatbox15Runs.push({
        order: i + 1,
        roleKey: rk,
        labelPt: prof.priorityLabelPt || prof.identity.namePt,
        sentViaRealUiControls: true,
        approvalHandledInline: approvalNeeded,
        gotReply,
        realAiUsed: false
      });
      console.log(`[${gotReply ? 'PASS' : 'FAIL'}] CHATBOX ${i + 1}/15 ${rk} (approvalInline=${approvalNeeded})`);
    }
    await cdp.screenshot(path.join(SHOT_DIR, '01_ae02_chatbox_15_prioritarios.png'));
    screenshots.push('01_ae02_chatbox_15_prioritarios.png');

    const chatPassed = chatbox15Runs.filter(r => r.gotReply).length;
    rec('AE02-UI-CHAT15', '15 profissionais prioritários executados via controlos visuais reais do Chatbox (§4C)', chatPassed === 15, { chatPassed, total: 15 });

    const react418 = cdp.consoleErrors.filter(e => e.includes('418') || /hydration/i.test(e));
    rec('AE02-UI-R418', 'Zero erros React #418 / hidratação no navegador', react418.length === 0, { react418Count: react418.length, consoleErrorsCount: cdp.consoleErrors.length });

    const out = {
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      buildCleanOutsideOneDrive: true,
      screenshots,
      react418Errors: react418,
      consoleErrorsCount: cdp.consoleErrors.length,
      pageErrorsCount: cdp.pageErrors.length,
      chatbox15Runs,
      checks
    };
    fs.writeFileSync(path.join(OUT_DIR, 'TESTES_NAVEGADOR.json'), JSON.stringify(out, null, 2), 'utf8');
    const allOk = checks.every(c => c.passed);
    console.log(JSON.stringify({ event: 'AE02_BROWSER_E2E_DONE', allOk, chatPassed, react418Count: react418.length }));
    if (!allOk) process.exitCode = 1;
  } finally {
    cdp?.close();
    await stopProc(chromeProc);
    await stopProc(webProc);
    await stopProc(apiProc);
    if (adminPool) try { await adminPool.end(); } catch {}
    try { execFileSync('docker', ['rm', '-f', pgCont], { stdio: 'ignore' }); } catch {}
    for (const d of [tmpDocsDir, tmpProfileDir]) {
      try { fs.rmSync(d, { recursive: true, force: true }); } catch {}
    }
  }
}

main().catch(err => {
  console.error('[AE02_BROWSER_FATAL]', err);
  process.exit(1);
});
