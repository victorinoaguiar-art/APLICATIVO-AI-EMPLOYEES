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
  applyProfessionalSpecializationMigrations
} from '../../packages/shared/dist/index.js';
import { exportTaskDocument } from '../../apps/api/dist/services/documentExportService.js';

const { Pool } = pg;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.3');
const RES_DIR = path.join(OUT_DIR, 'resultados');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
fs.mkdirSync(RES_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await wait(400);
  }
  throw new Error(`HTTP_TIMEOUT: ${url}`);
}

async function waitForPg(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 2000 });
    p.on('error', () => {});
    try {
      await p.query('SELECT 1');
      await p.end();
      return;
    } catch {
      try { await p.end(); } catch {}
      await wait(400);
    }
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
        const text = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(text);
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
      const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text || JSON.stringify(res.exceptionDetails);
      throw new Error(`CDP_EVAL_ERROR: ${desc}`);
    }
    return res.result?.value;
  }
  async navigateAndWait(url, timeoutMs = 20000) {
    await this.send('Page.navigate', { url });
    const expectedOrigin = new URL(url).origin;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const state = await this.eval(`({ origin: location.origin, ready: document.readyState })`);
        if (state && state.origin === expectedOrigin && state.ready === 'complete') return;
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
  close() {
    try { this.ws?.close(); } catch {}
  }
}

async function waitForDownloadedFile(dir, expectedName, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).filter(f => !f.endsWith('.crdownload') && !f.endsWith('.tmp'));
      const exact = files.find(f => f === expectedName);
      if (exact) return path.join(dir, exact);
    }
    await wait(250);
  }
  return null;
}

const FIVE_COMPANIES_DOCS = [
  { tenantId: 'tenant_alfa', name: 'EMPRESA TESTE ALFA', format: 'PDF', docId: 'ui_doc_alfa_pdf', fileName: 'alfa_balancete.pdf' },
  { tenantId: 'tenant_beta', name: 'EMPRESA TESTE BETA', format: 'DOCX', docId: 'ui_doc_beta_docx', fileName: 'beta_contrato.docx' },
  { tenantId: 'tenant_gama', name: 'EMPRESA TESTE GAMA', format: 'XLSX', docId: 'ui_doc_gama_xlsx', fileName: 'gama_orcamento.xlsx' },
  { tenantId: 'tenant_delta', name: 'EMPRESA TESTE DELTA', format: 'TXT', docId: 'ui_doc_delta_txt', fileName: 'delta_nota.txt' },
  { tenantId: 'tenant_epsilon', name: 'EMPRESA TESTE ÉPSILON', format: 'PDF', docId: 'ui_doc_epsilon_pdf', fileName: 'epsilon_relatorio.pdf' }
];

async function main() {
  const implCommit = process.env.IMPLEMENTATION_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ts = Date.now().toString(36);
  const pgCont = `ae013-e2e-pg-${ts}`;
  const pgPort = 55562;
  const apiPort = 4295;
  const webPort = 3295;
  const cdpPort = 9325;

  const pgPwd = crypto.randomBytes(16).toString('hex');
  const appPwd = crypto.randomBytes(16).toString('hex');
  const workerPwd = crypto.randomBytes(16).toString('hex');
  const auditorPwd = crypto.randomBytes(16).toString('hex');
  const backupPwd = crypto.randomBytes(16).toString('hex');
  const authSecret = crypto.randomBytes(32).toString('hex');
  const jwtSecret = crypto.randomBytes(32).toString('hex');
  const testAdminKey = crypto.randomBytes(24).toString('hex');

  const tmpBuildDir = path.resolve('C:\\Temp', 'ae01-3-clean-build');
  const tmpDocsDir = path.resolve('C:\\Temp', `ae013-docs-${ts}`);
  const tmpDownloadDir = path.resolve('C:\\Temp', `ae013-downloads-${ts}`);
  const tmpProfileDir = path.resolve('C:\\Temp', `ae013-chrome-${ts}`);
  fs.mkdirSync(tmpDocsDir, { recursive: true });
  fs.mkdirSync(tmpDownloadDir, { recursive: true });
  fs.mkdirSync(tmpProfileDir, { recursive: true });

  const tests = [];
  const rec = (id, name, passed, details = null) => {
    tests.push({ id, name, executed: true, passed: Boolean(passed), status: passed ? 'APROVADO' : 'REPROVADO', executionCommit: implCommit, details });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} — ${name}`);
  };
  const screenshots = [];
  const uiDownloads = [];

  let apiProc = null, webProc = null, chromeProc = null, adminPool = null, cdp = null, browserCdp = null;

  try {
    // === 1. Clean build apps/web outside OneDrive ===
    console.log('=== [1/4] Mirroring clean repo & building apps/web outside OneDrive ===');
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
      // robocopy exit codes 0-7 indicate success
      if ((err.status ?? 99) >= 8) throw err;
    }

    const buildOut = [];
    const runStep = (cmd, args, extraEnv = {}) => {
      const out = execFileSync(cmd, args, {
        cwd: tmpBuildDir,
        encoding: 'utf8',
        shell: true,
        env: { ...process.env, ...extraEnv }
      });
      buildOut.push(`$ ${cmd} ${args.join(' ')}\n${out.slice(-2500)}`);
    };
    runStep('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund']);
    runStep('npm', ['run', 'clean']);
    runStep('npm', ['run', 'build:packages']);
    runStep('npm', ['run', 'build:web'], { NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}` });
    fs.writeFileSync(
      path.join(RES_DIR, 'clean_build_web.txt'),
      `AE-01.3 Clean Build outside OneDrive (commit ${implCommit})\nGenerated: ${new Date().toISOString()}\n\n${buildOut.join('\n\n')}\n`,
      'utf8'
    );

    // === 2. Start isolated PostgreSQL 16 + migrations 001–006 + seed 5 companies & 4 formats ===
    console.log('=== [2/4] Starting isolated PostgreSQL 16 & seeding 5 companies ===');
    execFileSync('docker', ['run', '-d', '--name', pgCont, '-e', `POSTGRES_PASSWORD=${pgPwd}`, '-e', 'POSTGRES_DB=ae013_e2e', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: 'ignore' });
    const adminUrl = `postgres://postgres:${pgPwd}@127.0.0.1:${pgPort}/ae013_e2e`;
    await waitForPg(adminUrl);
    adminPool = new Pool({ connectionString: adminUrl, max: 6 });
    adminPool.on('error', () => {});

    await adminPool.query(`CREATE TABLE IF NOT EXISTS platform_records (table_name TEXT NOT NULL, id TEXT NOT NULL, data_json JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (table_name, id))`);
    await applyOperationalSecurityMigrations(adminPool);
    await applyWorkerQueueMigrations(adminPool);
    await applyDataConsolidationMigrations(adminPool, { skipRlsIfUnprivileged: false });
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(adminPool, { skipIfUnprivileged: false });

    for (const [role, pwd] of [['ae_app_runtime', appPwd], ['ae_worker_runtime', workerPwd], ['ae_auditor_ro', auditorPwd], ['ae_backup_role', backupPwd]]) {
      await adminPool.query(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${pwd}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
    }
    await applyCentralAuthAndSchedulerMigrations(adminPool, { skipIfUnprivileged: false });
    await applyProfessionalSpecializationMigrations(adminPool, { skipIfUnprivileged: false });

    const docSpecs = [];
    for (const spec of FIVE_COMPANIES_DOCS) {
      await adminPool.query(`INSERT INTO tenants (id, legal_name, lifecycle_state) VALUES ($1,$2,'ACTIVE') ON CONFLICT (id) DO NOTHING`, [spec.tenantId, spec.name]);
      await adminPool.query(`INSERT INTO users_rel (id, email, full_name, global_status, default_tenant_id) VALUES ($1,$1,$2,'ACTIVE',$3) ON CONFLICT (id) DO NOTHING`, [`admin_${spec.tenantId}@teste.ao`, `Admin ${spec.name}`, spec.tenantId]);
      await adminPool.query(`INSERT INTO user_tenant_memberships (id, user_id, tenant_id, role, permissions_json, status, granted_by) VALUES ($1,$2,$3,'ADMIN','["READ","WRITE","APPROVE","ADMIN"]'::jsonb,'ACTIVE','seed') ON CONFLICT (user_id, tenant_id) DO NOTHING`, [`utm_${spec.tenantId}`, `admin_${spec.tenantId}@teste.ao`, spec.tenantId]);
      const exp = exportTaskDocument(
        {
          id: spec.docId,
          title: spec.fileName.replace(/\.[^.]+$/, ''),
          output: `# Documento E2E — ${spec.name}\n\nValidação visual de download (${spec.format}) · 1 250 000,00 Kz · ç ã õ.\n\n| Item | Valor (Kz) |\n| --- | --- |\n| Parcela 1 | 1 250 000,00 |\n`
        },
        spec.format.toLowerCase(),
        { companyName: spec.name, city: 'Luanda', country: 'Angola', primaryColor: '#1e3a8a' }
      );
      const rel = `${spec.tenantId}/${spec.fileName}`;
      fs.mkdirSync(path.join(tmpDocsDir, spec.tenantId), { recursive: true });
      fs.writeFileSync(path.join(tmpDocsDir, rel), exp.buffer);
      const sha = crypto.createHash('sha256').update(exp.buffer).digest('hex');
      await adminPool.query(
        `INSERT INTO documents (id, tenant_id, filename, format, mime_type, size_bytes, current_version, storage_ref, sha256, status)
         VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8,'ACTIVE')`,
        [spec.docId, spec.tenantId, spec.fileName, spec.format, exp.mimeType, exp.buffer.length, rel, sha]
      );
      docSpecs.push({ ...spec, sha256: sha, sizeBytes: exp.buffer.length });
    }

    // === 3. Start API (ae_app_runtime) + next start ===
    console.log('=== [3/4] Starting API (ae_app_runtime) and production next start ===');
    const appDbUrl = `postgres://ae_app_runtime:${appPwd}@127.0.0.1:${pgPort}/ae013_e2e`;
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
        ALLOW_TEST_TOKEN_ISSUER: 'true',
        TEST_ADMIN_AUTHORIZATION_KEY: testAdminKey,
        AUTH_SECRET: authSecret,
        JWT_SECRET: jwtSecret,
        DOCUMENT_STORAGE_DIR: tmpDocsDir,
        CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${webPort}`,
        RATE_LIMIT_MAX: '5000',
        RATE_LIMIT_AUTH_MAX: '1000',
        PLATFORM_DB_PATH: path.resolve('C:\\Temp', `ae013-e2e-sqlite-${Date.now()}.db`),
        AUTH_DB_PATH: path.resolve('C:\\Temp', `ae013-e2e-auth-${Date.now()}.db`)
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

    // Issue tokens for all 5 companies
    const tokens = {};
    for (const ds of docSpecs) {
      const tr = await fetch(`http://127.0.0.1:${apiPort}/api/v1/auth/test-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId: ds.tenantId, userId: `admin_${ds.tenantId}@teste.ao`, roles: ['ADMIN'], permissions: ['READ', 'WRITE', 'APPROVE', 'ADMIN'] })
      });
      const tj = await tr.json();
      if (!tr.ok || !tj.token) throw new Error(`ISSUE_TOKEN_E2E_FAIL: ${tr.status} ${JSON.stringify(tj)}`);
      tokens[ds.tenantId] = tj.token;
    }

    // === 4. Launch Chrome CDP & execute §3.6 (real UI preview+download) + P59 + P61–P67, P70, P75 ===
    console.log('=== [4/4] Running Chrome CDP real UI tests ===');
    const chromePath = findChromePath();
    chromeProc = spawn(chromePath, [
      `--remote-debugging-port=${cdpPort}`,
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--window-size=1440,960',
      `--user-data-dir=${tmpProfileDir}`,
      'about:blank'
    ], { stdio: 'ignore' });
    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`);

    const verJson = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json();
    browserCdp = new CdpClient(verJson.webSocketDebuggerUrl);
    await browserCdp.connect(false);
    await browserCdp.send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: tmpDownloadDir,
      eventsEnabled: true
    });

    const targetRes = await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' });
    const targetJson = await targetRes.json();
    cdp = new CdpClient(targetJson.webSocketDebuggerUrl);
    await cdp.connect(true);
    const webUrl = `http://127.0.0.1:${webPort}`;
    await cdp.navigateAndWait(webUrl);

    // §3.6 & P59: Real visual UI preview modal + click "Descarregar" button across ALL 5 companies & 4 formats!
    for (const ds of docSpecs) {
      await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokens[ds.tenantId])});`);
      await cdp.navigateAndWait(webUrl);
      await wait(1200);
      await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Dados, Backups'))?.click();`);
      await cdp.waitForSelector(`[data-testid="doc-preview-${ds.docId}"]`, 10000);

      // Click Pré-visualizar button
      const previewOpened = await cdp.eval(`(() => {
        const btn = document.querySelector('[data-testid="doc-preview-${ds.docId}"]');
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      await wait(500);
      const modalVisible = await cdp.waitForSelector('[data-testid="doc-preview-modal"]', 5000);
      if (ds.tenantId === 'tenant_alfa') {
        await cdp.screenshot(path.join(SHOT_DIR, '01_ui_preview_documento_alfa.png'));
        screenshots.push('01_ui_preview_documento_alfa.png');
      }

      // Click real Download button inside preview modal
      const clickedDl = await cdp.eval(`(() => {
        const b = document.querySelector('[data-testid="doc-preview-modal-download"]') || document.querySelector('[data-testid="doc-download-${ds.docId}"]');
        if (!b) return false;
        b.click();
        return true;
      })()`);
      const diskPath = await waitForDownloadedFile(tmpDownloadDir, ds.fileName, 12000);
      let diskSha = null, diskSize = 0;
      if (diskPath && fs.existsSync(diskPath)) {
        const buf = fs.readFileSync(diskPath);
        diskSha = crypto.createHash('sha256').update(buf).digest('hex');
        diskSize = buf.length;
      }
      uiDownloads.push({
        tenantId: ds.tenantId,
        company: ds.name,
        format: ds.format,
        docId: ds.docId,
        fileName: ds.fileName,
        previewOpened,
        modalVisible,
        clickedDownloadButton: clickedDl,
        savedToDisk: Boolean(diskPath),
        diskSizeBytes: diskSize,
        expectedSizeBytes: ds.sizeBytes,
        expectedSha256: ds.sha256,
        actualSha256: diskSha,
        byteExactMatch: Boolean(diskPath) && diskSha === ds.sha256 && diskSize === ds.sizeBytes
      });
    }
    rec('P59', 'Download real pela interface (Pré-visualizar + clique Descarregar, 5 empresas, 4 formatos, SHA-256 em disco)', uiDownloads.every(d => d.byteExactMatch && d.previewOpened && d.modalVisible), uiDownloads);

    // Switch back to Alfa and test Centro de Competências Profissionais (P61–P67, P70, P75)
    await cdp.eval(`localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokens.tenant_alfa)});`);
    await cdp.navigateAndWait(webUrl);
    await wait(1200);
    await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Centro de Competências'))?.click();`);
    await wait(1800);
    const hasOverview = await cdp.eval(`document.body.innerText.includes('CENTRO DE COMPETÊNCIAS PROFISSIONAIS') && document.body.innerText.includes('500')`);
    await cdp.screenshot(path.join(SHOT_DIR, '02_centro_competencias_visao_geral.png'));
    screenshots.push('02_centro_competencias_visao_geral.png');
    rec('P61', 'Centro de Competências Profissionais carrega visão geral real (500 perfis)', hasOverview);

    // B. Catálogo — pesquisar por profissão e competência
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-catalog"]')?.click();`);
    await wait(1200);
    await cdp.eval(`(() => {
      const inp = document.querySelector('[data-testid="comp-search-q"]');
      if (!inp) return;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'Contabilista');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await wait(1000);
    const searchProfOk = await cdp.eval(`document.body.innerText.includes('Contabilista')`);
    rec('P62', 'Pesquisa por profissão no catálogo', searchProfOk);

    await cdp.eval(`(() => {
      const qInp = document.querySelector('[data-testid="comp-search-q"]');
      const cInp = document.querySelector('[data-testid="comp-search-competency"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      if (qInp) { setter.call(qInp, ''); qInp.dispatchEvent(new Event('input', { bubbles: true })); }
      if (cInp) { setter.call(cInp, 'PGC'); cInp.dispatchEvent(new Event('input', { bubbles: true })); }
    })()`);
    await wait(1000);
    const searchCompOk = await cdp.eval(`document.body.innerText.includes('Contabilidade')`);
    await cdp.screenshot(path.join(SHOT_DIR, '03_centro_competencias_catalogo.png'));
    screenshots.push('03_centro_competencias_catalogo.png');
    rec('P63', 'Pesquisa por competência (PGC) no catálogo', searchCompOk);

    // C. Ficha Profissional + personalização isolada + F5
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-profile"]')?.click();`);
    await wait(1200);
    const profOk = await cdp.eval(`document.body.innerText.includes('Personalização Isolada da Empresa') && document.body.innerText.includes('accounting_assistant')`);
    await cdp.eval(`(() => {
      const s = document.querySelector('[data-testid="comp-custom-sector"]');
      const t = document.querySelector('[data-testid="comp-custom-instructions"]');
      if (s) { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(s, 'Sector Teste E2E Alfa'); s.dispatchEvent(new Event('input', { bubbles: true })); }
      if (t) { Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(t, 'Personalização persistente E2E AE-01.3'); t.dispatchEvent(new Event('input', { bubbles: true })); }
    })()`);
    await cdp.eval(`document.querySelector('[data-testid="comp-custom-save"]')?.click();`);
    await wait(1500);
    await cdp.screenshot(path.join(SHOT_DIR, '04_centro_competencias_ficha.png'));
    screenshots.push('04_centro_competencias_ficha.png');
    rec('P64', 'Ficha profissional exibe competências, limitações e guarda personalização', profOk);

    // F. Comparação até 4 funcionários
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-compare"]')?.click();`);
    await wait(1200);
    const cmpOk = await cdp.eval(`document.body.innerText.includes('A comparar 4/4 profissionais')`);
    await cdp.screenshot(path.join(SHOT_DIR, '05_centro_competencias_comparacao.png'));
    screenshots.push('05_centro_competencias_comparacao.png');
    rec('P65', 'Comparação simultânea de 4 profissionais', cmpOk);

    // E. Avaliações
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-evaluations"]')?.click();`);
    await wait(1200);
    const evalOk = await cdp.eval(`document.body.innerText.includes('PENDENTE_ORCAMENTO') && document.body.innerText.includes('NAO_AVALIADO')`);
    rec('P66', 'Histórico de avaliações separa L1–L2 de L4–L5 (NAO_AVALIADO)', evalOk);

    // I. Histórico de Versões
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-versions"]')?.click();`);
    await wait(1200);
    const verOk = await cdp.eval(`document.body.innerText.includes('v1.0.0')`);
    rec('P67', 'Histórico de versões do perfil visível', verOk);

    // P70: F5 preserves customization from PostgreSQL!
    await cdp.navigateAndWait(webUrl);
    await wait(1200);
    await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Centro de Competências'))?.click();`);
    await cdp.waitForSelector('[data-testid="comp-tab-profile"]', 8000);
    await cdp.eval(`document.querySelector('[data-testid="comp-tab-profile"]')?.click();`);
    await cdp.waitForSelector('[data-testid="comp-custom-instructions"]', 8000);
    await wait(800);
    const f5Ok = await cdp.eval(`(document.querySelector('[data-testid="comp-custom-instructions"]')?.value || '').includes('Personalização persistente E2E AE-01.3')`);
    rec('P70', 'Preservação da personalização empresarial após F5', f5Ok);

    const react418 = cdp.consoleErrors.filter(e => e.includes('418') || /hydration/i.test(e));
    rec('P75', 'Build limpo apps/web fora do OneDrive + regressão React #418 = 0', react418.length === 0 && uiDownloads.every(d => d.byteExactMatch), { react418Count: react418.length, pageErrorsCount: cdp.pageErrors.length });

    fs.writeFileSync(path.join(RES_DIR, 'browser_e2e_ae01_3_results.json'), JSON.stringify({
      implementationCommit: implCommit,
      executedAt: new Date().toISOString(),
      testsCount: tests.length,
      passedCount: tests.filter(t => t.passed).length,
      failedCount: tests.filter(t => !t.passed).length,
      react418Errors: react418,
      consoleErrorsCount: cdp.consoleErrors.length,
      pageErrorsCount: cdp.pageErrors.length,
      screenshots,
      uiDownloads,
      tests
    }, null, 2), 'utf8');

    console.log(JSON.stringify({ event: 'AE013_BROWSER_E2E_DONE', passed: tests.filter(t => t.passed).length, total: tests.length, uiDownloadsOk: uiDownloads.filter(d => d.byteExactMatch).length, react418: react418.length }));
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
    console.error('[AE013_BROWSER_E2E_FATAL]', err?.stack || err);
    process.exit(1);
  });
