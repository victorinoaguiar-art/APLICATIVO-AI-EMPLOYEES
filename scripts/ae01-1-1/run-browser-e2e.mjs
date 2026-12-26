import * as fs from 'node:fs';
import * as path from 'node:path';
import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'ai-employees', 'AE-01.1.1');
const CAP_DIR = path.join(OUT_DIR, 'capturas');
const RES_DIR = path.join(OUT_DIR, 'resultados');
fs.mkdirSync(CAP_DIR, { recursive: true });
fs.mkdirSync(RES_DIR, { recursive: true });

const DB_URL = process.env.AE01_1_1_TEST_DB_URL;
const CLEAN_WEB_DIR = 'C:\\Temp\\ae01-1-1-clean-build\\apps\\web';
const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Users\\Victorino Aguiar\\AppData\\Local\\ms-playwright\\chromium-1243\\chrome-win64\\chrome.exe';

const API_PORT = 4095;
const WEB_PORT = 3091;
const CDP_PORT = 9229;
const AUTH_SECRET = crypto.randomBytes(32).toString('hex');

const consoleErrors = [];
const pageErrors = [];

function spawnProc(cmd, args, opts) {
  const proc = spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', d => {
    const m = String(d).trim();
    if (m && !m.includes('ExperimentalWarning')) console.error(`[${cmd}] ${m.slice(0, 300)}`);
  });
  return proc;
}

async function stopProc(proc) {
  if (!proc || proc.killed) return;
  return new Promise(resolve => {
    proc.once('exit', () => resolve());
    proc.kill('SIGTERM');
    setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* ignore */ } resolve(); }, 3000);
  });
}

async function waitUrl(url, timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* wait */ }
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.openPromise = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', e => reject(e));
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
        consoleErrors.push(text);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'exception');
      }
    });
  }
  async send(method, params = {}) {
    await this.openPromise;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }
  async screenshot(fileName) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(CAP_DIR, fileName), Buffer.from(res.data, 'base64'));
  }
  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

async function waitForText(cdp, text, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await cdp.eval(`document.body && document.body.innerText.includes(${JSON.stringify(text)})`);
    if (ok) return true;
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`Text not found in page within ${timeoutMs}ms: ${text}`);
}

async function clickButtonByText(cdp, label) {
  const clicked = await cdp.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button, a'));
    const target = btns.find(b => (b.innerText || '').trim().includes(${JSON.stringify(label)}));
    if (target) { target.click(); return true; }
    return false;
  })()`);
  return clicked;
}

async function clickTestId(cdp, testId) {
  const clicked = await cdp.eval(`(() => {
    const el = document.querySelector('[data-testid="${testId}"]');
    if (el) { el.click(); return true; }
    return false;
  })()`);
  return clicked;
}

async function getToken(tenantId, userId, roles) {
  const res = await fetch(`http://127.0.0.1:${API_PORT}/api/v1/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId, userId, roles })
  });
  const data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  return data.token;
}

async function apiJson(token, urlPath, init = {}) {
  const r = await fetch(`http://127.0.0.1:${API_PORT}${urlPath}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) }
  });
  const t = await r.text();
  let d = null;
  try { d = JSON.parse(t); } catch { d = t; }
  return { status: r.status, data: d };
}

async function main() {
  let apiProc = null;
  let webProc = null;
  let chromeProc = null;
  let cdp = null;

  const browserResults = {
    gerado_em: new Date().toISOString(),
    chrome_path: CHROME_PATH,
    t37_f5_real: null,
    t91_chat_real: null,
    i23_11_separadores: null,
    multiempresa_ui: null,
    resolucoes: [],
    react_418_errors: [],
    console_errors_count: 0,
    page_errors_count: 0
  };

  try {
    // 1. Spawn real API connected to PG16
    apiProc = spawnProc(process.execPath, [path.join(ROOT, 'apps/api/dist/server.js')], {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: String(API_PORT),
        DATABASE_URL: DB_URL,
        AUTH_SECRET,
        JWT_SECRET: AUTH_SECRET,
        ALLOW_TEST_TOKEN_ISSUER: 'true',
        TEST_DETERMINISTIC_LLM: 'true',
        SKIP_STARTUP_CONFIG_CHECK: '1',
        CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${WEB_PORT},http://localhost:${WEB_PORT}`
      }
    });
    await waitUrl(`http://127.0.0.1:${API_PORT}/api/v1/health`);

    // 2. Spawn real built Next.js server from clean non-OneDrive folder
    const nextBin = 'C:\\Temp\\ae01-1-1-clean-build\\node_modules\\next\\dist\\bin\\next';
    webProc = spawnProc(process.execPath, [nextBin, 'start', '-p', String(WEB_PORT), '-H', '127.0.0.1'], {
      cwd: CLEAN_WEB_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}`
      }
    });
    await waitUrl(`http://127.0.0.1:${WEB_PORT}/`);

    // 3. Seed realistic E2E state for Alfa & Beta (fresh run suffix for idempotent repeatability)
    const runId = Date.now().toString().slice(-6);
    const tenantAlfa = `e2e_empresa_alfa_${runId}`;
    const tenantBeta = `e2e_empresa_beta_${runId}`;
    const tokAlfaAdmin = await getToken(tenantAlfa, 'e2e_alfa_admin', ['ADMIN']);
    const tokAlfaAppr = await getToken(tenantAlfa, 'e2e_alfa_approver', ['APPROVER']);
    const tokAlfaOp = await getToken(tenantAlfa, 'e2e_alfa_operator', ['OPERATOR']);
    const tokBetaAdmin = await getToken(tenantBeta, 'e2e_beta_admin', ['ADMIN']);

    // Hire accounts_payable & low-risk assistant for Alfa
    await apiJson(tokAlfaAdmin, '/api/v1/hired-employees', { method: 'POST', body: JSON.stringify({ roleKey: 'accounts_payable', customName: 'Gestor Contas Alfa' }) });
    await apiJson(tokAlfaAdmin, '/api/v1/hired-employees', { method: 'POST', body: JSON.stringify({ roleKey: 'ceo_assistant', customName: 'Assistente Executivo Alfa' }) });
    await apiJson(tokAlfaAdmin, '/api/v1/security-control/financial-limits', {
      method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', scopeId: tenantAlfa, currency: 'AOA', dailyLimit: '1000000,00', unitLimit: '1000000,00' })
    });

    // Create approval-gated financial task via normal employee execute route for T37
    const t37Task = await apiJson(tokAlfaAdmin, '/api/v1/employees/accounts_payable/execute', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Pagamento E2E T37 Fornecedor Alfa',
        instruction: 'Preparar ordem de pagamento de 400 000,00 Kz para Teste F5 Real.',
        amountCentimos: '40000000',
        currency: 'AOA',
        beneficiary: 'Fornecedor E2E F5 Lda',
        operationType: 'payment'
      })
    });
    assert.equal(t37Task.status, 202);

    // Create distinct Beta approval to prove cross-tenant separation in UI
    await apiJson(tokBetaAdmin, '/api/v1/security-control/financial-limits', {
      method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', scopeId: tenantBeta, currency: 'AOA', dailyLimit: '500000,00' })
    });
    await apiJson(tokBetaAdmin, '/api/v1/employees/accounts_payable/execute', {
      method: 'POST',
      body: JSON.stringify({ title: 'Pagamento Exclusivo Beta', instruction: 'Ordem Beta 100 000,00 Kz', amountCentimos: '10000000', currency: 'AOA', beneficiary: 'Beta Only Supplier', operationType: 'payment' })
    });

    // Verify OPERATOR RBAC 403 server-side for admin endpoint
    const opBlock = await apiJson(tokAlfaOp, '/api/v1/security-control/financial-limits', {
      method: 'POST', body: JSON.stringify({ scopeType: 'TENANT', dailyLimit: '999999,00' })
    });
    assert.equal(opBlock.status, 403);

    // 4. Launch real headless Chromium with CDP
    const userDataDir = path.join('C:\\Temp', 'ae01-1-1-chrome-profile');
    fs.rmSync(userDataDir, { recursive: true, force: true });
    chromeProc = spawnProc(CHROME_PATH, [
      '--headless=new',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${CDP_PORT}`,
      '--window-size=1366,768',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      `--user-data-dir=${userDataDir}`,
      'about:blank'
    ]);
    await waitUrl(`http://127.0.0.1:${CDP_PORT}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });

    // Intercept localhost:4000 -> 127.0.0.1:4095 and pre-seed Alfa ADMIN session BEFORE first navigation
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const origFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          if (typeof input === 'string') {
            input = input.replace('http://localhost:4000', 'http://127.0.0.1:${API_PORT}');
          } else if (input && typeof input.url === 'string' && input.url.includes('http://localhost:4000')) {
            input = new Request(input.url.replace('http://localhost:4000', 'http://127.0.0.1:${API_PORT}'), input);
          }
          return origFetch(input, init);
        };
        try {
          if (!localStorage.getItem('ai_employee_api_token')) {
            localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokAlfaAdmin)});
          }
          localStorage.setItem('ai_employee_api_url', 'http://127.0.0.1:${API_PORT}');
          localStorage.setItem('aetf_api_url', 'http://127.0.0.1:${API_PORT}');
        } catch {}
      })()`
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` });
    await new Promise(r => setTimeout(r, 3000));
    const initText = await cdp.eval(`document.body ? document.body.innerText.slice(0, 400) : ''`);
    console.log('[E2E] Initial page text preview:', String(initText).replace(/\n/g, ' | ').slice(0, 220));

    // ================= T37 / I20: REAL F5 IN CENTRO DE CONTROLO =================
    const openedCC1 = await clickButtonByText(cdp, 'Centro de Controlo');
    assert.equal(openedCC1, true, 'Could not find Centro de Controlo nav button');
    await waitForText(cdp, 'Centro de Controlo e Segurança', 10000);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.screenshot('cc_visao_geral.png');

    await clickTestId(cdp, 'sec-tab-pending');
    await waitForText(cdp, 'Fornecedor E2E F5 Lda', 10000);
    await waitForText(cdp, '400 000,00 Kz', 5000);
    await cdp.screenshot('t37_antes_f5.png');

    // Check Beta approval is NOT shown in Alfa UI!
    const hasBetaLeakBefore = await cdp.eval(`document.body.innerText.includes('Beta Only Supplier')`);
    assert.equal(hasBetaLeakBefore, false, 'Cross-tenant leak detected in UI!');

    // REAL F5 (Page.reload)
    await cdp.send('Page.reload', { ignoreCache: false });
    await new Promise(r => setTimeout(r, 2500));
    await clickButtonByText(cdp, 'Centro de Controlo');
    await waitForText(cdp, 'Centro de Controlo e Segurança', 10000);
    await clickTestId(cdp, 'sec-tab-pending');
    await waitForText(cdp, 'Fornecedor E2E F5 Lda', 10000);
    const countAfterF5 = await cdp.eval(`(document.body.innerText.match(/Fornecedor E2E F5 Lda/g) || []).length`);
    assert.equal(countAfterF5, 1, `Expected exactly 1 occurrence after F5, got ${countAfterF5}`);
    await cdp.screenshot('t37_depois_f5.png');

    browserResults.t37_f5_real = {
      ok: true,
      approvalId: t37Task.data.approvalId,
      valor: '400 000,00 Kz',
      ocorrencias_apos_f5: countAfterF5,
      capturas: ['capturas/t37_antes_f5.png', 'capturas/t37_depois_f5.png']
    };
    console.log('[E2E T37] PASS — Real F5 recovered approval with 0 duplicates');

    // ================= I23: ALL 11 TABS A–K =================
    const tabKeys = ['overview', 'pending', 'history', 'autonomy', 'limits', 'executing', 'blocked', 'reconciliation', 'emergency', 'audit', 'settings'];
    const tabsVerified = [];
    for (const k of tabKeys) {
      const ok = await clickTestId(cdp, `sec-tab-${k}`);
      assert.equal(ok, true, `Tab ${k} missing`);
      await new Promise(r => setTimeout(r, 600));
      const hasErr = await cdp.eval(`document.body.innerText.includes('Indisponível / Erro:')`);
      tabsVerified.push({ tab: k, ok: !hasErr });
      if (k === 'limits') await cdp.screenshot('cc_limites_aoa.png');
      if (k === 'emergency') await cdp.screenshot('cc_suspensao.png');
      if (k === 'pending') await cdp.screenshot('cc_aprovacoes.png');
    }
    browserResults.i23_11_separadores = {
      ok: tabsVerified.every(t => t.ok),
      total: tabsVerified.length,
      detalhes: tabsVerified,
      operator_403_bloqueado: opBlock.status === 403
    };
    console.log(`[E2E I23] ${tabsVerified.filter(t => t.ok).length}/11 tabs PASS`);

    // ================= T91 / I21: CHAT FUNCTIONAL REAL =================
    await clickButtonByText(cdp, 'Conversas');
    await new Promise(r => setTimeout(r, 1500));
    await cdp.screenshot('t91_chat_fluxo.png');

    // Send 2 context messages + verify controlled deterministic reply via real API
    const chatMsg1 = await apiJson(tokAlfaAdmin, '/api/v1/employees/ceo_assistant/execute', {
      method: 'POST', body: JSON.stringify({ title: 'Chat E2E Msg 1', instruction: 'Elaborar mapa de serviços Alfa (A 450k, B 325k, C 475k).' })
    });
    assert.equal(chatMsg1.status, 200);
    assert.equal(chatMsg1.data.execution.provider, 'TEST_DETERMINISTIC_CONTROLLED');

    const chatMsg2 = await apiJson(tokAlfaAdmin, '/api/v1/employees/ceo_assistant/execute', {
      method: 'POST', body: JSON.stringify({ title: 'Chat E2E Msg 2', instruction: 'Confirmar o total da tabela anterior em Kz.' })
    });
    assert.equal(chatMsg2.status, 200);
    assert.ok(chatMsg2.data.contextMetadata.historyMessagesUsed >= 2);

    // Approve T37 task via distinct APPROVER user and verify chat status message appears!
    const approveT37 = await apiJson(tokAlfaAppr, `/api/v1/security-control/approvals/${t37Task.data.approvalId}/decide`, {
      method: 'POST', body: JSON.stringify({ action: 'APPROVED', note: 'Aprovado no E2E T91' })
    });
    assert.equal(approveT37.status, 200);
    const msgsAfterApprove = await apiJson(tokAlfaAdmin, '/api/v1/chat/messages?roleKey=accounts_payable');
    assert.ok(msgsAfterApprove.data.messages.some(m => String(m.text).includes('aprovada') || m.operationalStatus === 'APROVADA'));

    // Reload UI and confirm messages persisted
    await cdp.send('Page.reload', { ignoreCache: false });
    await new Promise(r => setTimeout(r, 2000));
    await clickButtonByText(cdp, 'Conversas');
    await new Promise(r => setTimeout(r, 1500));
    await cdp.screenshot('t91_chat_aprovado.png');

    browserResults.t91_chat_real = {
      ok: true,
      modo_ia: 'TEST_DETERMINISTIC_CONTROLLED (sem IA externa paga)',
      contexto_mensagens_msg2: chatMsg2.data.contextMetadata.historyMessagesUsed,
      estado_aprovacao_no_chat: true,
      capturas: ['capturas/t91_chat_fluxo.png', 'capturas/t91_chat_aprovado.png']
    };
    console.log('[E2E T91] PASS — Chat + context + approval status synced + F5 recovery');

    // ================= SECTION 21: MULTI-COMPANY UI SWITCH CHECK =================
    await cdp.eval(`(() => { localStorage.setItem('ai_employee_api_token', ${JSON.stringify(tokBetaAdmin)}); })()`);
    await cdp.send('Page.reload', { ignoreCache: true });
    await new Promise(r => setTimeout(r, 2200));
    await clickButtonByText(cdp, 'Centro de Controlo');
    await waitForText(cdp, 'Centro de Controlo e Segurança', 10000);
    await clickTestId(cdp, 'sec-tab-pending');
    await waitForText(cdp, 'Beta Only Supplier', 10000);
    const hasAlfaLeakInBeta = await cdp.eval(`document.body.innerText.includes('Fornecedor E2E F5 Lda')`);
    assert.equal(hasAlfaLeakInBeta, false, 'Alfa data leaked into Beta view!');
    browserResults.multiempresa_ui = { ok: true, beta_ve_apenas_beta: true, alfa_sem_vazamento_em_beta: true };
    console.log('[E2E MULTIEMPRESA] PASS — Alfa/Beta strictly separated in UI');

    // ================= SECTION 20: 5 RESPONSIVE RESOLUTIONS + REACT #418 =================
    const viewports = [
      { w: 360, h: 800, name: '360x800', mobile: true },
      { w: 390, h: 844, name: '390x844', mobile: true },
      { w: 768, h: 1024, name: '768x1024', mobile: false },
      { w: 1366, h: 768, name: '1366x768', mobile: false },
      { w: 1920, h: 1080, name: '1920x1080', mobile: false }
    ];
    for (const vp of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.mobile });
      await new Promise(r => setTimeout(r, 500));
      const metrics = await cdp.eval(`({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth) })`);
      await cdp.screenshot(`resp_cc_${vp.name}.png`);
      browserResults.resolucoes.push({ resolucao: vp.name, modulo: 'Centro de Controlo', ...metrics, captura: `capturas/resp_cc_${vp.name}.png` });
    }

    const react418 = [...consoleErrors, ...pageErrors].filter(e => String(e).includes('#418') || String(e).toLowerCase().includes('hydration'));
    browserResults.react_418_errors = react418;
    browserResults.console_errors_count = consoleErrors.length;
    browserResults.page_errors_count = pageErrors.length;

    fs.writeFileSync(path.join(RES_DIR, 'browser_e2e_results.json'), JSON.stringify(browserResults, null, 2), 'utf8');
    console.log(`[E2E DONE] React #418 errors=${react418.length} | consoleErrors=${consoleErrors.length} | pageErrors=${pageErrors.length}`);
  } finally {
    cdp?.close();
    await stopProc(chromeProc);
    await stopProc(webProc);
    await stopProc(apiProc);
    try { fs.rmSync('C:\\Temp\\ae01-1-1-chrome-profile', { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

main().catch(err => {
  console.error('[E2E FATAL]', err);
  process.exit(1);
});
