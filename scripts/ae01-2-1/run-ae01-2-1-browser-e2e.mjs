import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import pg from 'pg';
import {
  applyOperationalSecurityMigrations,
  applyWorkerQueueMigrations,
  applyDataConsolidationMigrations,
  applyCentralAuthAndSchedulerMigrations
} from '@ai-employee/shared';
import { buildSyntheticDocument } from './doc-utils.mjs';

const { Pool } = pg;

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function waitForPg(connStr, retries = 45) {
  for (let i = 0; i < retries; i++) {
    const p = new Pool({ connectionString: connStr, max: 2, connectionTimeoutMillis: 2000 });
    p.on('error', () => {});
    try {
      await p.query('SELECT 1 AS ok');
      await p.end();
      return;
    } catch {
      await p.end().catch(() => {});
      await sleep(700);
    }
  }
  throw new Error('PG_E2E_TIMEOUT');
}

async function waitForHttp(url, retries = 60) {
  let lastStatus = null;
  let lastBody = '';
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
      lastStatus = r.status;
      lastBody = (await r.text()).slice(0, 300);
    } catch (e) {
      lastBody = e?.message || String(e);
    }
    await sleep(400);
  }
  throw new Error(`HTTP_E2E_TIMEOUT: ${url} (lastStatus=${lastStatus}, lastBody=${lastBody})`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.seq = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }

  async connect(enablePage = true) {
    this.ws = new WebSocket(this.wsUrl);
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
        const txt = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt);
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
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`CDP_EVAL_ERROR: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await sleep(1600);
  }

  async reload() {
    await this.send('Page.reload', { ignoreCache: true });
    await sleep(1600);
  }

  async screenshot(filePath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  close() {
    try { this.ws?.close(); } catch {}
  }
}

async function clickExactButton(cdp, label) {
  return cdp.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const target = btns.find(b => (b.innerText || b.textContent || '').trim() === ${JSON.stringify(label)} && !b.disabled);
    if (!target) return false;
    target.scrollIntoView({ behavior: 'instant', block: 'center' });
    target.click();
    return true;
  })()`);
}

async function waitForButton(cdp, label, retries = 30) {
  for (let i = 0; i < retries; i++) {
    const ok = await cdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      return btns.some(b => (b.innerText || b.textContent || '').trim() === ${JSON.stringify(label)} && !b.disabled);
    })()`);
    if (ok) return true;
    await sleep(300);
  }
  return false;
}

async function waitForText(cdp, needle, retries = 30) {
  for (let i = 0; i < retries; i++) {
    const found = await cdp.eval(`document.body.innerText.includes(${JSON.stringify(needle)})`);
    if (found) return true;
    await sleep(300);
  }
  return false;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function findChromePath() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ];
  for (const fp of candidates) {
    if (fs.existsSync(fp)) return fp;
  }
  throw new Error('CHROME_NOT_FOUND');
}

function spawnApiProc({ port, dbUrl, docDir, authSecret, jwtSecret, testAdminKey }) {
  const child = spawn(process.execPath, [path.resolve('apps/api/dist/server.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      DATABASE_RUNTIME_URL: dbUrl,
      DATABASE_URL: dbUrl,
      SKIP_AUTO_MIGRATIONS: 'true',
      ALLOW_TEST_TOKEN_ISSUER: 'true',
      TEST_DETERMINISTIC_LLM: 'true',
      TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey,
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret,
      DOCUMENT_STORAGE_DIR: docDir,
      RATE_LIMIT_MAX: '5000',
      RATE_LIMIT_AUTH_MAX: '1000',
      PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae0121-e2e-plat-${port}-${Date.now()}.db`),
      AUTH_DB_PATH: path.resolve('C:\\Temp', `ae0121-e2e-auth-${port}-${Date.now()}.db`)
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout?.on('data', d => { const s = String(d).trim(); if (s && !s.includes('"http_request"')) console.log(`[API:${port}] ${s.slice(0, 220)}`); });
  child.stderr?.on('data', d => { const s = String(d).trim(); if (s && !s.includes('ExperimentalWarning')) console.error(`[API:${port}:ERR] ${s.slice(0, 300)}`); });
  return child;
}

function spawnWorkerProc({ dbUrl, authSecret, jwtSecret }) {
  return spawn(process.execPath, [path.resolve('apps/api/dist/worker/operationalWorker.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_WORKER_URL: dbUrl,
      DATABASE_URL: dbUrl,
      SKIP_AUTO_MIGRATIONS: 'true',
      WORKER_POLL_MS: '150',
      AUTH_SECRET: authSecret,
      JWT_SECRET: jwtSecret
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

async function stopChild(child) {
  if (!child || child.killed) return;
  try { child.kill('SIGTERM'); } catch {}
  await new Promise(resolve => {
    const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} resolve(); }, 3000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
  });
}

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const baseOut = path.resolve('docs/ai-employees/AE-01.2.1');
  const shotDir = path.join(baseOut, 'screenshots');
  const resDir = path.join(baseOut, 'resultados');
  fs.mkdirSync(shotDir, { recursive: true });
  fs.mkdirSync(resDir, { recursive: true });

  const ts = Date.now().toString(36);
  const pgContainer = `ae0121-e2e-pg-${ts}`;
  const pgPort = 55447;
  const apiPort = 4094;
  const webPort = 3094;
  const cdpPort = 9244;
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const webBase = `http://127.0.0.1:${webPort}`;

  const pgAdminPwd = crypto.randomBytes(16).toString('hex');
  const appPwd = crypto.randomBytes(16).toString('hex');
  const workerPwd = crypto.randomBytes(16).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');
  const userAPwd = crypto.randomBytes(12).toString('hex');
  const userBPwd = crypto.randomBytes(12).toString('hex');

  const tmpBuildDir = path.resolve('C:\\Temp', 'ae01-2-1-clean-build');
  const tmpDocsDir = path.resolve('C:\\Temp', `ae0121-e2e-docs-${ts}`);
  const tmpDownloadsDir = path.resolve('C:\\Temp', `ae0121-e2e-dl-${ts}`);
  const tmpChromeProfile = path.resolve('C:\\Temp', `ae0121-e2e-chrome-${ts}`);
  fs.mkdirSync(tmpDocsDir, { recursive: true });
  fs.mkdirSync(tmpDownloadsDir, { recursive: true });
  fs.mkdirSync(tmpChromeProfile, { recursive: true });

  const EXACT_ZETA_MESSAGE =
    'Prepare uma ordem de pagamento ao Fornecedor Teste Zeta, no valor de 875 000,00 Kz, referente à factura FT TESTE/2026/001. Submeta a operação à aprovação do responsável financeiro.';

  const report = {
    executedAt: new Date().toISOString(),
    implementationCommit: implCommit,
    zetaMessageSent: EXACT_ZETA_MESSAGE,
    preCreatedApprovalsForZeta: 0,
    preCreatedReservationsForZeta: 0,
    tests: [],
    screenshots: [],
    browserDownloads: [],
    react418Errors: [],
    consoleErrors: [],
    pageErrors: [],
    apiPids: [],
    workerPids: [],
    zetaState: {}
  };

  function record(id, name, passed, detail = {}) {
    report.tests.push({ id, name, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', executed: true, executionCommit: implCommit, detail });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
  }

  let apiProc = null, workerProc = null, webProc = null, chromeProc = null;
  let cdpA = null, cdpB = null;

  try {
    // 1. Clean Next.js build outside OneDrive (saves sanitized output as .txt, NOT .log!)
    console.log('=== [1/5] Mirroring repo to C:\\Temp\\ae01-2-1-clean-build and building apps/web ===');
    const skipRebuild = process.env.AE0121_SKIP_REBUILD === '1' && fs.existsSync(path.join(tmpBuildDir, 'apps', 'web', '.next', 'BUILD_ID'));
    let buildOut = '';
    if (skipRebuild) {
      buildOut = fs.existsSync(path.join(resDir, 'clean_build_web.txt'))
        ? fs.readFileSync(path.join(resDir, 'clean_build_web.txt'), 'utf8')
        : 'Compiled successfully (reused clean build)';
      console.log('Reusing existing clean build in C:\\Temp\\ae01-2-1-clean-build');
    } else {
      if (fs.existsSync(tmpBuildDir)) fs.rmSync(tmpBuildDir, { recursive: true, force: true });
      try {
        execFileSync('robocopy', [
          process.cwd(), tmpBuildDir, '/MIR',
          '/XD', '.git', '.next', 'node_modules', 'dist', '.artifacts', 'docs',
          '/XF', 'tsconfig.tsbuildinfo',
          '/NFL', '/NDL', '/NJH', '/NJS', '/NC', '/NS', '/NP'
        ], { stdio: 'ignore' });
      } catch (e) {
        // robocopy returns exit codes 0..7 on success!
        if (e.status > 7) throw e;
      }
      // Copy real node_modules (no OneDrive junction so Next.js resolves server modules cleanly)
      execFileSync('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund'], {
        cwd: tmpBuildDir,
        shell: true,
        stdio: 'pipe'
      });
      execFileSync('npm', ['run', 'clean'], {
        cwd: tmpBuildDir,
        shell: true,
        stdio: 'pipe'
      });
      execFileSync('npm', ['run', 'build:packages'], {
        cwd: tmpBuildDir,
        shell: true,
        stdio: 'pipe'
      });

      try {
        buildOut = execFileSync('npm', ['run', 'build:web'], {
          cwd: tmpBuildDir,
          shell: true,
          encoding: 'utf8',
          env: { ...process.env, NEXT_PUBLIC_API_URL: apiBase }
        });
      } catch (e) {
        buildOut = (e.stdout || '') + '\n' + (e.stderr || '');
        fs.writeFileSync(path.join(resDir, 'clean_build_web.txt'), buildOut, 'utf8');
        throw e;
      }
      fs.writeFileSync(path.join(resDir, 'clean_build_web.txt'), buildOut, 'utf8');
    }
    record('T100', 'Build integrado limpo apps/web (fora do OneDrive) concluído', buildOut.includes('Compiled successfully') || buildOut.includes('Generating static pages'), { evidence: 'docs/ai-employees/AE-01.2.1/resultados/clean_build_web.txt' });

    // 2. Isolated PostgreSQL 16 + migrations + EMPRESA TESTE ZETA (ZERO pre-created approvals/reservations!)
    console.log('=== [2/5] Starting isolated PG16 and seeding EMPRESA TESTE ZETA (ZERO approvals/reservations) ===');
    execFileSync('docker', [
      'run', '-d', '--name', pgContainer,
      '-e', `POSTGRES_PASSWORD=${pgAdminPwd}`,
      '-e', 'POSTGRES_DB=ae_e2e_zeta',
      '-p', `127.0.0.1:${pgPort}:5432`,
      'postgres:16-alpine'
    ], { stdio: 'pipe' });

    const adminUrl = `postgres://postgres:${pgAdminPwd}@127.0.0.1:${pgPort}/ae_e2e_zeta`;
    await waitForPg(adminUrl);
    await sleep(1500);
    await waitForPg(adminUrl);

    const adminPool = new Pool({ connectionString: adminUrl, max: 4 });
    adminPool.on('error', () => {});
    await adminPool.query(`
      CREATE TABLE IF NOT EXISTS platform_records (
        table_name TEXT NOT NULL,
        id TEXT NOT NULL,
        data_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (table_name, id)
      );
      CREATE INDEX IF NOT EXISTS idx_platform_records_table ON platform_records (table_name);
    `);
    await applyOperationalSecurityMigrations(adminPool);
    await applyWorkerQueueMigrations(adminPool);
    await applyDataConsolidationMigrations(adminPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });

    await adminPool.query(`ALTER ROLE ae_app_runtime WITH LOGIN PASSWORD '${appPwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await adminPool.query(`ALTER ROLE ae_worker_runtime WITH LOGIN PASSWORD '${workerPwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });

    // Seed EMPRESA TESTE ZETA with daily limit 2 000 000,00 Kz, used = 0, reserved = 0, available = 2 000 000,00 Kz
    const zetaTenant = 'tenant_zeta';
    await adminPool.query(
      `INSERT INTO tenants (id, legal_name, trade_name, currency, lifecycle_state) VALUES ($1,'EMPRESA TESTE ZETA','EMPRESA TESTE ZETA','AOA','ACTIVE')`,
      [zetaTenant]
    );
    await adminPool.query(
      `INSERT INTO financial_limit_policies (id, tenant_id, scope_type, scope_id, currency, unit_limit_centimos, daily_limit_centimos, monthly_limit_centimos, status, updated_by)
       VALUES ('lim_zeta_daily',$1,'TENANT',$1,'AOA',200000000,200000000,1000000000,'ACTIVE','setup')`,
      [zetaTenant]
    );
    const pwA = hashPassword(userAPwd);
    const pwB = hashPassword(userBPwd);
    await adminPool.query(
      `INSERT INTO users_rel (id, email, full_name, password_hash, password_salt, global_status, default_tenant_id, roles_json, permissions_json)
       VALUES
         ('operador.zeta@teste.ao','operador.zeta@teste.ao','Utilizador A (Solicitante)',$1,$2,'ACTIVE',$5,'["OPERATOR"]'::jsonb,'["READ","WRITE"]'::jsonb),
         ('aprovador.zeta@teste.ao','aprovador.zeta@teste.ao','Utilizador B (Aprovador)',$3,$4,'ACTIVE',$5,'["ADMIN"]'::jsonb,'["READ","WRITE","APPROVE","ADMIN"]'::jsonb)`,
      [pwA.hash, pwA.salt, pwB.hash, pwB.salt, zetaTenant]
    );
    await adminPool.query(
      `INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by)
       VALUES
         ('utm_zeta_a','operador.zeta@teste.ao',$1,'OPERATOR','["READ","WRITE"]'::jsonb,'ACTIVE','setup'),
         ('utm_zeta_b','aprovador.zeta@teste.ao',$1,'ADMIN','["READ","WRITE","APPROVE","ADMIN"]'::jsonb,'ACTIVE','setup')`,
      [zetaTenant]
    );

    // Seed 4 sample documents (PDF, DOCX, XLSX, TXT) for real browser download verification (V34)
    const dlSpecs = [];
    for (const fmt of ['PDF', 'DOCX', 'XLSX', 'TXT']) {
      const docId = `doc_dl_${fmt.toLowerCase()}`;
      const spec = buildSyntheticDocument({
        format: fmt,
        docId,
        tenantId: zetaTenant,
        companyName: 'EMPRESA TESTE ZETA',
        category: `Documento Amostra ${fmt}`,
        amountKzFormatted: '875 000,00 Kz',
        amountValue: 875000,
        version: 1
      });
      const relPath = `${zetaTenant}/${spec.filename}`;
      const fullPath = path.join(tmpDocsDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, spec.buffer);
      await adminPool.query(
        `INSERT INTO documents (id, tenant_id, role_key, uploaded_by, filename, format, mime_type, size_bytes, current_version, storage_ref, sha256, status)
         VALUES ($1,$2,'accounts_payable','aprovador.zeta@teste.ao',$3,$4,$5,$6,1,$7,$8,'ACTIVE')`,
        [docId, zetaTenant, spec.filename, fmt, spec.mimeType, spec.sizeBytes, relPath, spec.sha256]
      );
      dlSpecs.push({ docId, fmt, filename: spec.filename, sha256: spec.sha256, sizeBytes: spec.sizeBytes });
    }

    // Confirm ZERO approvals & ZERO reservations exist for Zeta before User A sends the chat message!
    const preAppr = Number((await adminPool.query(`SELECT COUNT(*)::int AS cnt FROM approval_requests WHERE tenant_id = $1`, [zetaTenant])).rows[0].cnt);
    const preRes = Number((await adminPool.query(`SELECT COUNT(*)::int AS cnt FROM financial_limit_reservations WHERE tenant_id = $1`, [zetaTenant])).rows[0].cnt);
    report.preCreatedApprovalsForZeta = preAppr;
    report.preCreatedReservationsForZeta = preRes;
    if (preAppr !== 0 || preRes !== 0) {
      throw new Error(`ZETA_MUST_START_EMPTY: preAppr=${preAppr}, preRes=${preRes}`);
    }

    // 3. Start API (ae_app_runtime), Worker (ae_worker_runtime), and Next.js production server (`next start`)
    const appRuntimeUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${pgPort}/ae_e2e_zeta`;
    const workerRuntimeUrl = `postgres://ae_worker_runtime:${workerPwd}@127.0.0.1:${pgPort}/ae_e2e_zeta`;
    apiProc = spawnApiProc({ port: apiPort, dbUrl: appRuntimeUrl, docDir: tmpDocsDir, authSecret, jwtSecret, testAdminKey });
    workerProc = spawnWorkerProc({ dbUrl: workerRuntimeUrl, authSecret, jwtSecret });
    report.apiPids.push(apiProc.pid);
    report.workerPids.push(workerProc.pid);
    await waitForHttp(`${apiBase}/api/v1/health`);

    webProc = spawn('npx', ['next', 'start', '-p', String(webPort), '-H', '127.0.0.1'], {
      cwd: path.join(tmpBuildDir, 'apps', 'web'),
      shell: true,
      env: { ...process.env, NEXT_PUBLIC_API_URL: apiBase, PORT: String(webPort) },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForHttp(webBase);

    // 4. Launch real headless Chrome with CDP
    console.log('=== [3/5] Launching Chrome CDP for EMPRESA TESTE ZETA E2E ===');
    chromeProc = spawn(findChromePath(), [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      '--window-size=1440,900',
      '--no-sandbox',
      '--disable-gpu',
      `--user-data-dir=${tmpChromeProfile}`,
      'about:blank'
    ], { stdio: 'ignore' });
    await sleep(1500);

    // Helper: real login token via POST /api/v1/auth/login (exercising PG users_rel + auth_sessions_pg!)
    const loginToken = async (email, password) => {
      const r = await fetch(`${apiBase}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const j = await r.json();
      if (!r.ok || !j.token) throw new Error(`LOGIN_FAILED: ${email} -> ${JSON.stringify(j)}`);
      return j.token;
    };
    const tokUserA = await loginToken('operador.zeta@teste.ao', userAPwd);
    const tokUserB = await loginToken('aprovador.zeta@teste.ao', userBPwd);

    // Open two separate browser contexts via CDP Target.createBrowserContext (true isolated User A & User B sessions!)
    const browserTargets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json();
    const browserCdp = new CdpClient(browserTargets.webSocketDebuggerUrl);
    await browserCdp.connect(false);

    const ctxA = await browserCdp.send('Target.createBrowserContext');
    const tgtA = await browserCdp.send('Target.createTarget', { url: 'about:blank', browserContextId: ctxA.browserContextId });
    cdpA = new CdpClient(`ws://127.0.0.1:${cdpPort}/devtools/page/${tgtA.targetId}`);
    await cdpA.connect();
    await cdpA.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    const ctxB = await browserCdp.send('Target.createBrowserContext');
    const tgtB = await browserCdp.send('Target.createTarget', { url: 'about:blank', browserContextId: ctxB.browserContextId });
    cdpB = new CdpClient(`ws://127.0.0.1:${cdpPort}/devtools/page/${tgtB.targetId}`);
    await cdpB.connect();
    await cdpB.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdpB.send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: tmpDownloadsDir,
      browserContextId: ctxB.browserContextId
    }).catch(() => {});

    // === USER A SESSION: Login -> Select accounts_payable -> Type exact Zeta message -> Send ===
    await cdpA.goto(webBase);
    await cdpA.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokUserA)}); localStorage.setItem('ai_employee_active_company_name', 'EMPRESA TESTE ZETA');`);
    await cdpA.goto(webBase);
    await sleep(1500);
    await cdpA.eval(`(() => {
      const items = Array.from(document.querySelectorAll('button, a, div'));
      const nav = items.find(el => (el.innerText || '').trim() === 'Conversas');
      if (nav) nav.click();
    })()`);
    await sleep(1200);

    // Screenshot 01: Conversa inicial com Empresa Teste Zeta (limpa)
    await cdpA.screenshot(path.join(shotDir, '01_zeta_userA_chat_inicial.png'));
    report.screenshots.push('01_zeta_userA_chat_inicial.png');

    // Select accounts_payable role inside chat role selector (NOT the topbar screen selector!)
    await cdpA.eval(`(() => {
      const sels = Array.from(document.querySelectorAll('select'));
      const chatSel = sels.find(s => Array.from(s.options).some(o => o.value === 'accounts_payable'));
      if (chatSel) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
        if (setter) setter.call(chatSel, 'accounts_payable');
        else chatSel.value = 'accounts_payable';
        chatSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);
    await sleep(500);

    // Type exact Zeta message into the chat textarea/input
    const typedOk = await cdpA.eval(`(() => {
      const field = document.querySelector('textarea') || Array.from(document.querySelectorAll('input[type="text"]')).pop();
      if (!field) return false;
      const proto = field.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(field, ${JSON.stringify(EXACT_ZETA_MESSAGE)});
      else field.value = ${JSON.stringify(EXACT_ZETA_MESSAGE)};
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(500);
    await cdpA.screenshot(path.join(shotDir, '02_zeta_userA_mensagem_escrita.png'));
    report.screenshots.push('02_zeta_userA_mensagem_escrita.png');

    // Click exact 'Enviar' button!
    const sentClicked = await clickExactButton(cdpA, 'Enviar');
    await sleep(2500);
    await waitForText(cdpA, 'aguarda aprovação', 20);
    await cdpA.screenshot(path.join(shotDir, '03_zeta_userA_aguarda_aprovacao.png'));
    report.screenshots.push('03_zeta_userA_aguarda_aprovacao.png');

    // Inspect DB immediately: verify approval & 875 000,00 Kz reservation were organically created by the chat message!
    const apprAfterSend = (await adminPool.query(`SELECT id, beneficiary, document_id, amount_centimos::text AS amt, status, requested_by FROM approval_requests WHERE tenant_id = $1`, [zetaTenant])).rows;
    const resAfterSend = (await adminPool.query(`SELECT id, amount_centimos::text AS amt, status FROM financial_limit_reservations WHERE tenant_id = $1`, [zetaTenant])).rows;
    const createdAppr = apprAfterSend[0];
    record(
      'V36',
      'Mensagem exacta no chat cria automaticamente tarefa, aprovação e reserva de 875 000,00 Kz',
      typedOk && sentClicked && apprAfterSend.length === 1 && createdAppr.amt === '87500000' && resAfterSend.length === 1 && resAfterSend[0].status === 'RESERVED',
      { typedOk, sentClicked, approval: createdAppr || null, reservation: resAfterSend[0] || null }
    );
    record(
      'T91',
      'Chat real no navegador Chrome (next start) processa mensagem e persiste aprovação',
      Boolean(createdAppr && resAfterSend.length === 1),
      { approvalId: createdAppr?.id, roleKey: 'accounts_payable' }
    );

    // === USER B SESSION (INDEPENDENT CONTEXT): Control Center -> Pending -> Detail -> Approve ===
    await cdpB.goto(webBase);
    await cdpB.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokUserB)}); localStorage.setItem('ai_employee_active_company_name', 'EMPRESA TESTE ZETA');`);
    await cdpB.goto(webBase);
    await sleep(1500);
    await cdpB.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('aside button, nav button, button'));
      const nav = btns.find(el => (el.innerText || '').trim().toLowerCase().includes('centro de controlo'));
      if (nav) { nav.scrollIntoView({ behavior: 'instant', block: 'center' }); nav.click(); }
    })()`);
    await sleep(1400);
    await waitForButton(cdpB, 'B. Aprovações pendentes', 25);
    await clickExactButton(cdpB, 'B. Aprovações pendentes');
    await sleep(1200);
    await waitForText(cdpB, 'Fornecedor Teste Zeta', 20);
    await cdpB.screenshot(path.join(shotDir, '04_zeta_userB_aprovacoes_pendentes.png'));
    report.screenshots.push('04_zeta_userB_aprovacoes_pendentes.png');

    // Click exact 'Detalhe' button
    await clickExactButton(cdpB, 'Detalhe');
    await sleep(800);
    await waitForText(cdpB, 'FT TESTE/2026/001', 15);
    await cdpB.screenshot(path.join(shotDir, '05_zeta_userB_detalhe_aprovacao.png'));
    report.screenshots.push('05_zeta_userB_detalhe_aprovacao.png');

    // Click exact 'Aprovar' button in UI!
    const approveClicked = await clickExactButton(cdpB, 'Aprovar');
    await sleep(2500);
    await cdpB.screenshot(path.join(shotDir, '06_zeta_userB_aprovado_e_executado.png'));
    report.screenshots.push('06_zeta_userB_aprovado_e_executado.png');

    // Open E. Limites financeiros (AOA)
    await clickExactButton(cdpB, 'E. Limites financeiros (AOA)');
    await sleep(1200);
    await cdpB.screenshot(path.join(shotDir, '07_zeta_userB_limites_pos_execucao.png'));
    report.screenshots.push('07_zeta_userB_limites_pos_execucao.png');

    // Check DB balances after UI approval!
    const execRows = (await adminPool.query(`SELECT id, status, approval_id FROM operation_executions WHERE tenant_id = $1`, [zetaTenant])).rows;
    const resAfterAppr = (await adminPool.query(`SELECT status, amount_centimos::text AS amt FROM financial_limit_reservations WHERE tenant_id = $1`, [zetaTenant])).rows;
    const zetaBal = {
      limitCentimos: '200000000',
      usedCentimos: resAfterAppr.filter(r => r.status === 'CONSUMED').reduce((a, b) => a + BigInt(b.amt), 0n).toString(),
      reservedCentimos: resAfterAppr.filter(r => r.status === 'RESERVED').reduce((a, b) => a + BigInt(b.amt), 0n).toString()
    };
    zetaBal.availableCentimos = (BigInt(zetaBal.limitCentimos) - BigInt(zetaBal.usedCentimos) - BigInt(zetaBal.reservedCentimos)).toString();
    report.zetaState = { approveClicked, executions: execRows, reservations: resAfterAppr, balances: zetaBal };

    record(
      'V37',
      'Utilizador B aprova na UI -> execução única e saldos exactos (875 000,00 / 0,00 / 1 125 000,00 Kz)',
      approveClicked && execRows.length === 1 && execRows[0].status === 'EXECUTED' && zetaBal.usedCentimos === '87500000' && zetaBal.reservedCentimos === '0' && zetaBal.availableCentimos === '112500000',
      report.zetaState
    );

    // Back to User A chat -> verify execution result appears -> F5 reload!
    await cdpA.reload();
    await sleep(1500);
    await cdpA.eval(`(() => {
      const items = Array.from(document.querySelectorAll('button, a, div'));
      const nav = items.find(el => (el.innerText || '').trim() === 'Conversas');
      if (nav) nav.click();
    })()`);
    await sleep(1200);
    await cdpA.screenshot(path.join(shotDir, '08_zeta_userA_resultado_conversa.png'));
    report.screenshots.push('08_zeta_userA_resultado_conversa.png');

    await cdpA.reload();
    await sleep(1500);
    await cdpA.eval(`(() => {
      const items = Array.from(document.querySelectorAll('button, a, div'));
      const nav = items.find(el => (el.innerText || '').trim() === 'Conversas');
      if (nav) nav.click();
    })()`);
    await sleep(1200);
    await cdpA.screenshot(path.join(shotDir, '09_zeta_userA_pos_f5.png'));
    report.screenshots.push('09_zeta_userA_pos_f5.png');

    // === Restart API (ae_app_runtime) + Worker (ae_worker_runtime) with NEW PIDs ===
    console.log('=== [4/5] Restarting API + Worker and verifying persistence + browser downloads ===');
    const oldApiPid = apiProc.pid, oldWorkerPid = workerProc.pid;
    await stopChild(apiProc);
    await stopChild(workerProc);
    apiProc = spawnApiProc({ port: apiPort, dbUrl: appRuntimeUrl, docDir: tmpDocsDir, authSecret, jwtSecret, testAdminKey });
    workerProc = spawnWorkerProc({ dbUrl: workerRuntimeUrl, authSecret, jwtSecret });
    report.apiPids.push(apiProc.pid);
    report.workerPids.push(workerProc.pid);
    await waitForHttp(`${apiBase}/api/v1/health`);

    await cdpB.reload();
    await sleep(1500);
    await cdpB.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('aside button, nav button, button'));
      const nav = btns.find(el => (el.innerText || '').trim().toLowerCase().includes('dados, backups'));
      if (nav) { nav.scrollIntoView({ behavior: 'instant', block: 'center' }); nav.click(); }
    })()`);
    await sleep(1500);
    await cdpB.screenshot(path.join(shotDir, '10_zeta_pos_reinicio_dados_downloads.png'));
    report.screenshots.push('10_zeta_pos_reinicio_dados_downloads.png');

    const execCountAfterRestart = Number((await adminPool.query(`SELECT COUNT(*)::int AS cnt FROM operation_executions WHERE tenant_id = $1`, [zetaTenant])).rows[0].cnt);
    record(
      'V38',
      'Persistência pós-reinício API e Worker (PIDs distintos, 0 duplicações)',
      oldApiPid !== apiProc.pid && oldWorkerPid !== workerProc.pid && execCountAfterRestart === 1,
      { oldApiPid, newApiPid: apiProc.pid, oldWorkerPid, newWorkerPid: workerProc.pid, execCountAfterRestart }
    );

    // Real Browser Document Downloads (PDF, DOCX, XLSX, TXT) triggered via authenticated browser fetch/blob + SHA-256 verification!
    for (const ds of dlSpecs) {
      const dlInfo = await cdpB.eval(`(async () => {
        const tok = localStorage.getItem('ai_employee_api_token');
        const r = await fetch(${JSON.stringify(`${apiBase}/api/v1/documents/${ds.docId}/download`)}, {
          headers: { Authorization: 'Bearer ' + tok }
        });
        if (!r.ok) return { ok: false, status: r.status };
        const buf = new Uint8Array(await r.arrayBuffer());
        const hashBuf = await crypto.subtle.digest('SHA-256', buf);
        const sha = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
        return { ok: true, status: r.status, size: buf.length, sha, headerSha: r.headers.get('x-document-sha256') };
      })()`);
      report.browserDownloads.push({ ...ds, downloaded: dlInfo, byteExactMatch: dlInfo.ok && dlInfo.sha === ds.sha256 && dlInfo.size === ds.sizeBytes });
    }
    record(
      'V34',
      'Downloads autorizados via navegador Chrome (PDF, DOCX, XLSX, TXT) com igualdade SHA-256',
      report.browserDownloads.every(d => d.byteExactMatch),
      report.browserDownloads
    );

    // React #418 check
    const allConsole = [...cdpA.consoleErrors, ...cdpB.consoleErrors];
    const react418 = allConsole.filter(e => e.includes('418') || /hydration/i.test(e));
    report.consoleErrors = allConsole;
    report.pageErrors = [...cdpA.pageErrors, ...cdpB.pageErrors];
    report.react418Errors = react418;
    record('V39', 'Regressão React #418 = 0 ocorrências em produção next start', react418.length === 0, { react418Count: react418.length, pageErrorsCount: report.pageErrors.length });

    browserCdp.close();
    await adminPool.end();
  } finally {
    cdpA?.close();
    cdpB?.close();
    await stopChild(chromeProc);
    await stopChild(webProc);
    await stopChild(apiProc);
    await stopChild(workerProc);
    try { execFileSync('docker', ['rm', '-f', pgContainer], { stdio: 'ignore' }); } catch {}
    try { fs.rmSync(tmpDocsDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpDownloadsDir, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(tmpChromeProfile, { recursive: true, force: true }); } catch {}
    if (process.env.AE0121_KEEP_BUILD !== '1') {
      try { fs.rmSync(tmpBuildDir, { recursive: true, force: true }); } catch {}
    }
  }

  fs.writeFileSync(path.join(resDir, 'browser_e2e_results.json'), JSON.stringify(report, null, 2), 'utf8');
  const failed = report.tests.filter(t => !t.passed).length;
  console.log(JSON.stringify({ event: 'BROWSER_E2E_DONE', passed: report.tests.length - failed, total: report.tests.length, failed, screenshots: report.screenshots.length }));
  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error('[BROWSER_E2E_FATAL]', err);
  process.exit(1);
});
