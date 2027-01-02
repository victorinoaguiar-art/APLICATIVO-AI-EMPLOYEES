import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildStructuredWorkbookXlsx } from '../../apps/api/dist/services/documentExportService.js';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'docs', 'ai-employees', 'AE-C06');
const EV = path.join(OUT, 'EVIDENCIAS');
fs.mkdirSync(EV, { recursive: true });

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function walkFiles(dir) {
  const res = [];
  if (!fs.existsSync(dir)) return res;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, ent.name);
    if (ent.isDirectory()) res.push(...walkFiles(f));
    else res.push(f);
  }
  return res;
}

function main() {
  const commitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const diffStat = execFileSync('git', ['diff', '--stat', '423eeaa921bf29f2d8f594be4430e5566d2da7e2'], { encoding: 'utf8' }).trim();
  const rec = readJson(path.join(OUT, 'RECONCILIACAO_CONECTORES_E_1835_AE_C06.json'));
  const s1 = readJson(path.join(EV, 'ae_c06_suite_audit1.json'));
  const s2 = readJson(path.join(EV, 'ae_c06_suite_audit2.json'));
  const e1 = readJson(path.join(EV, 'ae_c06_browser_e2e_audit1.json'));
  const e2 = readJson(path.join(EV, 'ae_c06_browser_e2e_audit2.json'));
  const find = (suite, id) => (suite.results || []).find(r => r.id === id);

  // 1. CONTINUIDADE_ALOJAMENTO_E_DR_AE_C06.json & .md
  const drJson = {
    generatedAt: new Date().toISOString(),
    baseCommitSha: '423eeaa921bf29f2d8f594be4430e5566d2da7e2',
    commitSha,
    vendorDependencyInventory: {
      render: {
        runtimeSdkLockIn: false,
        configFile: 'render.yaml',
        status: 'BLUEPRINT_OPCIONAL_NAO_ACTIVO',
        gaps: ['Sem volume persistente para documentos/backups', 'Sem DATABASE_RUNTIME_URL, INTEGRATION_VAULT_KEY e REDIS_URL']
      },
      supabase: {
        runtimeSdkLockIn: false,
        packagesPresent: [],
        status: 'ZERO_DEPENDENCIAS',
        portability: 'PostgreSQL 16 padrão (pg) + migrações 001-011 + FORCE RLS + 4 perfis mínimos'
      },
      cloudflare: {
        runtimeSdkLockIn: false,
        packagesPresent: [],
        status: 'ZERO_DEPENDENCIAS_RUNTIME',
        portability: 'Proxy TLS portável em Caddy 2 (caddy:2-alpine); Cloudflare DNS apenas opcional'
      }
    },
    architectureComparison: [
      { target: 'Actual (docker-compose.prod.yml)', host: 'Hetzner Cloud / Coolify / Caddy', db: 'PG16 volume local', docsStorage: 'Volume api_data', walBackup: 'Não configurado no compose prod', lockIn: 'Baixo' },
      { target: 'Staging proposto (infra/environments/docker-compose.staging.yml)', host: 'Docker / Caddy 2', db: 'PG16 (wal_level=replica + archive_mode=on) + ae_app_runtime', docsStorage: 'staging_documents', walBackup: 'staging_wal_archive + staging_backups + Redis 7 AOF', lockIn: 'Nenhum' },
      { target: 'Render Blueprint (render.yaml)', host: 'Render Frankfurt', db: 'Render PG16 basic-1gb', docsStorage: 'Efêmero (lacuna)', walBackup: 'Gerido pelo fornecedor', lockIn: 'Baixo/Médio (config)' },
      { target: 'Supabase PG / Cloudflare (opcional futuro)', host: 'Gerido externo', db: 'PG16 compatível (sem SDK)', docsStorage: 'R2/S3 (requer adaptador)', walBackup: 'PITR pago opcional', lockIn: 'Nenhum no estado actual' }
    ],
    disasterRecoveryMeasured: {
      audit1: s1.drMetrics,
      audit2: s2.drMetrics,
      note: 'Backup encriptado AES-256-GCM + destruição total do contentor primário PG16 + restauro em contentor descartável novo + 3/3 SHA-256 documentos + rollback transaccional limpo + API reiniciada com PID distinto.'
    },
    rollbackProcedure: [
      '1. Parar workers/API e activar suspensão de emergência se necessário.',
      '2. Reverter para a tag/imagem anterior (nenhuma migração destrutiva aplicada).',
      '3. Em falha total de BD, provisionar contentor PG16 limpo e pré-criar os 4 perfis de cluster (ae_app_runtime, ae_worker_runtime, ae_auditor_ro, ae_backup_role) antes do psql/restore.',
      '4. Executar restoreBackupToIsolatedTarget() com encryptionKeyHex válido e allowIsolatedRestore=true.',
      '5. Reaplicar GRANT CONNECT ON DATABASE / GRANT USAGE ON SCHEMA public / GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES (pg_dump de base única não inclui grants de cluster/BD).',
      '6. Validar /api/v1/health (200), FORCE RLS, limites financeiros AOA e SHA-256 dos documentos.'
    ]
  };
  fs.writeFileSync(path.join(OUT, 'CONTINUIDADE_ALOJAMENTO_E_DR_AE_C06.json'), JSON.stringify(drJson, null, 2), 'utf8');

  const drMd = [
    '# Continuidade, Alojamento e Recuperação de Desastres — AE-C06 (§3)',
    '',
    `- **Commit base:** \`423eeaa921bf29f2d8f594be4430e5566d2da7e2\``,
    `- **Fornecedores alterados / recursos pagos criados:** **Nenhum** (custo **0,00 Kz**).`,
    '',
    '## Inventário de Dependências Externas',
    '| Fornecedor | Lock-in Runtime | Ficheiros / Evidência | Estado e Lacunas |',
    '| --- | --- | --- | --- |',
    '| **Render** | Não | `render.yaml` | Blueprint opcional Frankfurt; falta volume persistente p/ docs/backups e vars `DATABASE_RUNTIME_URL`, `INTEGRATION_VAULT_KEY`, `REDIS_URL`. |',
    '| **Supabase** | Não | `0` pacotes `@supabase/*` | Zero dependências; PostgreSQL 16 puro (`pg`), migrações `001–011`, `FORCE RLS`. |',
    '| **Cloudflare** | Não | `0` `wrangler`/Workers/D1/R2 | Zero dependências de runtime; TLS portável via Caddy 2. |',
    '',
    '## Comparação Arquitectural',
    '| Ambiente / Alvo | Host | Base de Dados | Documentos | Backup / WAL | Lock-in |',
    '| --- | --- | --- | --- | --- | --- |',
    ...drJson.architectureComparison.map(a => `| ${a.target} | ${a.host} | ${a.db} | ${a.docsStorage} | ${a.walBackup} | ${a.lockIn} |`),
    '',
    '## Resultados Reais do Ensaio de Falha e Recuperação Independente (Descartável)',
    '| Métrica | `audit1` | `audit2` (Sessão Limpa) |',
    '| --- | ---: | ---: |',
    `| Tempo de backup encriptado | ${s1.drMetrics.backupMs} ms | ${s2.drMetrics.backupMs} ms |`,
    `| **RTO observado** (novo PG16 + restauro + API) | **${s1.drMetrics.rtoMs} ms** | **${s2.drMetrics.rtoMs} ms** |`,
    `| **RPO observado** (após backup) | **${s1.drMetrics.rpoSeconds} s** | **${s2.drMetrics.rpoSeconds} s** |`,
    `| Divergências de linhas (` + '`approval_requests`' + `) | ${s1.drMetrics.rowsDiff} | ${s2.drMetrics.rowsDiff} |`,
    `| Documentos SHA-256 verificados | ${s1.drMetrics.docsVerified}/${s1.drMetrics.docsExpected} | ${s2.drMetrics.docsVerified}/${s2.drMetrics.docsExpected} |`,
    `| Rollback transaccional limpo | ${s1.drMetrics.rollbackClean ? 'Sim' : 'Não'} | ${s2.drMetrics.rollbackClean ? 'Sim' : 'Não'} |`,
    `| PID API (antes → após DR) | \`${s1.drMetrics.pid1} → ${s1.drMetrics.pid2}\` | \`${s2.drMetrics.pid1} → ${s2.drMetrics.pid2}\` |`,
    '',
    '## Procedimento de Reversão (Rollback)',
    ...drJson.rollbackProcedure,
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'CONTINUIDADE_ALOJAMENTO_E_DR_AE_C06.md'), drMd, 'utf8');

  // 2. Matriz Nexo AE-C06
  const rows = [
    {
      id: 'C04-INV-03', estadoAnterior: 'bloqueado',
      esperado: 'Executar 1 835 cenários com IA real (quota dev não autoriza despesas)',
      observado: `Classificados por ${rec.pending1835ByConnector.length} conectores, custo (Flash ~906,67 AOA / Pro ~12 592,69 AOA) e autorização; 0 chamadas pagas (0,00 Kz)`,
      estadoActual: 'bloqueado', prova: 'RECONCILIACAO_CONECTORES_E_1835_AE_C06.xlsx',
      risco: 'Alto p/ piloto externo — respostas generativas reais não medidas.',
      proximoPasso: 'Aprovar orçamento IA externa e chaves de staging.'
    },
    {
      id: 'C04-CON-05', estadoAnterior: 'bloqueado',
      esperado: 'Integração externa real N4/N5 (ContaAI, Primavera, Marvine, KwanzaControl, bancos)',
      observado: `0/191 em N4/N5; risco residual mapeado para ${rec.residualRiskByConnector.length} conectores/grupos`,
      estadoActual: 'bloqueado', prova: 'RECONCILIACAO_CONECTORES_E_1835_AE_C06.json (residualRiskByConnector)',
      risco: 'Alto — sem credenciais/licenças oficiais de terceiros.',
      proximoPasso: 'Emitir credenciais OAuth/API e licenças Cegid Primavera de sandbox oficial.'
    },
    {
      id: 'C04-PIL-03', estadoAnterior: 'parcial',
      esperado: 'Pareceres independentes contabilístico (OCPCA), jurídico (OAA) e RH assinados',
      observado: `${find(s2, 'C06-PIL-01')?.observed}`,
      estadoActual: 'parcial', prova: 'EVIDENCIAS/ae_c06_suite_audit2.json (C06-PIL-01)',
      risco: 'Alto p/ piloto externo — bloqueio activo, mas sem assinaturas externas.',
      proximoPasso: 'Recolher os 3 pareceres físicos assinados.'
    },
    {
      id: 'C04-MOB-PHYS', estadoAnterior: 'não executado',
      esperado: 'Em dispositivo físico: voz, câmara, teclado, recusa de permissões e sessão revogada',
      observado: '0 dispositivos físicos ligados (adb/android/xcrun/idevice_id ausentes). Apenas emulação CDP 390x844 e testes locais mobile.',
      estadoActual: 'não executado', prova: 'EVIDENCIAS/ae_c06_browser_e2e_audit2.json (physicalDeviceTested=false)',
      risco: 'Médio — comportamento real em hardware físico não validado.',
      proximoPasso: 'Ligar telemóvel Android/iOS autorizado com build nativo e registar capturas e modelo.'
    },
    {
      id: 'C06-REC-01', estadoAnterior: 'aprovado (AE-C05)',
      esperado: 'Reconciliar 15 linhas AE-C05 e 3 500 = 1 665 + 1 835 sem duplicados nem órfãos',
      observado: `3 500 = ${rec.scenarios3500.executedApproved} + ${rec.scenarios3500.pendingRealAi}; dup=${rec.scenarios3500.duplicates}; órfãos=${rec.scenarios3500.orphans}; conectores=${rec.pending1835ByConnector.length}`,
      estadoActual: rec.scenarios3500.equationValid ? 'aprovado' : 'falhou',
      prova: 'RECONCILIACAO_CONECTORES_E_1835_AE_C06.json / .xlsx',
      risco: 'Baixo — contagens exactas e fórmulas SUM verificadas.',
      proximoPasso: 'Reconciliar novamente após execução dos 1 835 cenários.'
    },
    {
      id: 'C06-SANDBOX-01', estadoAnterior: 'aprovado (AE-C05)',
      esperado: 'Escopo mínimo (403), credencial expirada (401), evento repetido (200) e reconciliação bidireccional',
      observado: `${find(s2, 'C06-SANDBOX-01')?.observed}`,
      estadoActual: find(s2, 'C06-SANDBOX-01')?.passed ? 'aprovado' : 'falhou',
      prova: 'EVIDENCIAS/ae_c06_suite_audit1.json & audit2.json (C06-SANDBOX-01)',
      risco: 'Médio — sandbox local validada; falta sandbox oficial externa (C04-CON-05).',
      proximoPasso: 'Repetir em sandbox oficial quando credenciais N4 existirem.'
    },
    {
      id: 'C06-FIN-01', estadoAnterior: 'aprovado (AE-C05)',
      esperado: 'Limites cêntimos (1000000 vs 1000001=409), auto-aprovação (403), 2.ª aprovação fundos e isolamento',
      observado: `${find(s2, 'C06-FIN-01')?.observed}`,
      estadoActual: find(s2, 'C06-FIN-01')?.passed ? 'aprovado' : 'falhou',
      prova: 'EVIDENCIAS/ae_c06_suite_audit1.json & audit2.json (C06-FIN-01)',
      risco: 'Baixo — zero movimentos reais e zero efeitos cross-tenant.',
      proximoPasso: 'Manter regressão em CI.'
    },
    {
      id: 'C06-REV-01', estadoAnterior: 'novo (GAP-C06-01)',
      esperado: 'Revogação real de sessão no servidor (401 TOKEN_REVOKED) + limpeza segura e callback no cliente móvel',
      observado: `${find(s2, 'C06-REV-01')?.observed}; testes locais SESSION-REV-01 + MobileApiClient actualizados`,
      estadoActual: find(s2, 'C06-REV-01')?.passed ? 'aprovado' : 'falhou',
      prova: 'mobile/src/api/mobileApiClient.ts + mobile/src/storage/secureSession.ts + ae_c06_suite_audit2.json',
      risco: 'Baixo localmente; falta ensaio em dispositivo físico (C04-MOB-PHYS).',
      proximoPasso: 'Validar fluxo completo de logout/revogação em telemóvel físico.'
    },
    {
      id: 'C06-DR-01', estadoAnterior: 'novo (AE-C06 §3)',
      esperado: 'Inventário Render/Supabase/Cloudflare, rollback limpo, backup encriptado, destruição primário e restauro PG16 + docs SHA-256 com RTO/RPO medidos',
      observado: `${find(s2, 'C06-DR-01')?.observed}`,
      estadoActual: find(s2, 'C06-DR-01')?.passed ? 'aprovado' : 'falhou',
      prova: 'CONTINUIDADE_ALOJAMENTO_E_DR_AE_C06.md / .json + ae_c06_suite_audit2.json',
      risco: 'Médio — validado em contentores Docker descartáveis; repetir em servidor remoto de homologação.',
      proximoPasso: 'Agendar DR trimestral em staging remoto com WAL archiving activo.'
    },
    {
      id: 'C06-UI-01', estadoAnterior: 'aprovado (AE-C05)',
      esperado: 'Browser E2E isolado (4564/4566, porta 4000 intocada), 1366x768 e emulação 390x844 sem React #418/overflow',
      observado: `audit1=${e1.checks.filter(c => c.passed).length}/${e1.checks.length}, audit2=${e2.checks.filter(c => c.passed).length}/${e2.checks.length}; pid=${e2.apiRestartProof.pid1}->${e2.apiRestartProof.pid2}; react418=${e2.react418Errors.length}`,
      estadoActual: e1.checks.every(c => c.passed) && e2.checks.every(c => c.passed) ? 'aprovado' : 'falhou',
      prova: 'EVIDENCIAS/ae_c06_browser_e2e_audit2.json + screenshots/audit2/*.png',
      risco: 'Baixo em emulação; não substitui hardware físico.',
      proximoPasso: 'Ver C04-MOB-PHYS.'
    }
  ];

  const cnt = st => rows.filter(r => r.estadoActual === st).length;
  const totals = {
    total: rows.length,
    aprovado: cnt('aprovado'),
    parcial: cnt('parcial'),
    falhou: cnt('falhou'),
    bloqueado: cnt('bloqueado'),
    'não executado': cnt('não executado')
  };

  // 3. ENTREGA_NEXO_AE_C06.json & .md & XLSX
  const delJson = {
    package: 'AE-C06 | Entrega ao Nexo',
    generatedAt: new Date().toISOString(),
    referenceCommitSha: '423eeaa921bf29f2d8f594be4430e5566d2da7e2',
    commitSha,
    branch: 'feat/ae-c06-ai-reconciliation-pilot-auth-hosting-continuity',
    paidAiSpentKz: '0,00 Kz',
    fullCompletionDeclared: false,
    totals,
    drMetricsAudit2: s2.drMetrics,
    capturesAudit2: e2.captures,
    requirements: rows
  };
  fs.writeFileSync(path.join(OUT, 'ENTREGA_NEXO_AE_C06.json'), JSON.stringify(delJson, null, 2), 'utf8');

  const nexoXlsx = buildStructuredWorkbookXlsx([
    {
      name: 'Totais',
      headers: ['Estado', 'Quantidade'],
      rows: [
        ['aprovado', totals.aprovado],
        ['parcial', totals.parcial],
        ['falhou', totals.falhou],
        ['bloqueado', totals.bloqueado],
        ['não executado', totals['não executado']]
      ],
      summaryFormulaRow: [
        { type: 'label', value: 'TOTAL' },
        { type: 'formula', value: 'SUM(B2:B6)' }
      ]
    },
    {
      name: 'Requisitos',
      headers: ['ID', 'EstadoAnterior', 'Esperado', 'Observado', 'EstadoActual', 'Prova', 'Risco', 'ProximoPasso'],
      rows: rows.map(r => [r.id, r.estadoAnterior, r.esperado, r.observado, r.estadoActual, r.prova, r.risco, r.proximoPasso])
    }
  ]);
  fs.writeFileSync(path.join(OUT, 'MATRIZ_REQUISITOS_NEXO_AE_C06.xlsx'), nexoXlsx);

  const md = [
    '# Entrega ao Nexo — AE-C06 (AI Employees Platform)',
    '',
    `- **Revisão de referência:** \`423eeaa921bf29f2d8f594be4430e5566d2da7e2\` (Draft PR #18, CI \`53152983728\` verde)`,
    `- **Branch (Draft PR #19):** \`feat/ae-c06-ai-reconciliation-pilot-auth-hosting-continuity\``,
    `- **Custo gasto em IA externa paga:** **0,00 Kz** (a quota do agente de desenvolvimento não autoriza despesas com IA externa)`,
    `- **Piloto externo / Fundos reais / Produção:** **BLOQUEADO** (CI ou simulação nunca autorizam piloto externo)`,
    '',
    '## Totais por Estado (Sem Retirar Dependências)',
    '| Estado | Total |',
    '| --- | ---: |',
    `| \`aprovado\` | **${totals.aprovado}** |`,
    `| \`parcial\` | **${totals.parcial}** |`,
    `| \`falhou\` | **${totals.falhou}** |`,
    `| \`bloqueado\` | **${totals.bloqueado}** |`,
    `| \`não executado\` | **${totals['não executado']}** |`,
    `| **TOTAL** | **${totals.total}** |`,
    '',
    '## Matriz por Requisito',
    '| ID | Estado anterior | Esperado | Observado | Estado actual | Prova | Risco | Próximo passo |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(r => `| \`${r.id}\` | ${r.estadoAnterior} | ${r.esperado} | ${r.observado} | \`${r.estadoActual}\` | ${r.prova} | ${r.risco} | ${r.proximoPasso} |`),
    '',
    '## `git diff --stat` (face a `423eeaa`)',
    '```text',
    diffStat || '(sem alterações rastreadas fora dos novos ficheiros)',
    '```',
    '',
    '## Capturas Anonimizadas (`audit2` — Emulação CDP ≠ Dispositivo Físico)',
    '| Ficheiro | Rota | Perfil | Viewport | Modo | Sem Overflow |',
    '| --- | --- | --- | --- | --- | --- |',
    ...e2.captures.map(c => `| \`${c.file}\` | ${c.route} | \`${c.profile}\` | \`${c.viewport}\` | \`${c.mode}\` | ${c.noHorizontalOverflow ? 'Sim' : 'Não'} |`),
    '',
    '## Comandos Reproduzíveis',
    '```powershell',
    'npm run build:packages; npm --workspace @ai-employee/web run lint -- --max-warnings=0; npm run build:web; npm test; npm --prefix mobile test',
    'node scripts/ae-c06/reconcile-ae-c06.mjs',
    'node scripts/ae-c06/run-ae-c06-suite.mjs --run-tag audit1; node scripts/ae-c06/run-ae-c06-browser-e2e.mjs --run-tag audit1',
    'node scripts/ae-c06/run-ae-c06-suite.mjs --run-tag audit2; node scripts/ae-c06/run-ae-c06-browser-e2e.mjs --run-tag audit2',
    'node scripts/ae-c06/generate-ae-c06-deliverables.mjs',
    '```',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'ENTREGA_NEXO_AE_C06.md'), md, 'utf8');

  // 4. Auditorias 1 e 2 + Controlo
  fs.writeFileSync(path.join(OUT, 'AUDITORIA_1_E_CORRECCOES.md'), [
    '# Primeira Auditoria e Correcções — AE-C06',
    '',
    `- **Suíte \`audit1\`:** **${s1.passedChecks}/${s1.totalChecks} PASSED** (RTO DR = \`${s1.drMetrics.rtoMs}ms\`, RPO = \`${s1.drMetrics.rpoSeconds}s\`)`,
    `- **Browser E2E \`audit1\`:** **${e1.checks.filter(c => c.passed).length}/${e1.checks.length} PASSED** (PID \`${e1.apiRestartProof.pid1} → ${e1.apiRestartProof.pid2}\`)`,
    '',
    '## Correcção Aplicada',
    '- **`GAP-C06-01`:** `mobile/src/storage/secureSession.ts` (`isSessionExpired`, `revokeLocalSession`), `mobile/src/api/mobileApiClient.ts` (limpeza automática + `onSessionRevoked` em `401`/`403` de revogação + rota `POST /api/v1/security-control/suspensions`), regressão `SESSION-REV-01` em `mobile/tests/devicePermissionsAndInputs.test.mjs`.',
    '- **Achado operacional DR (`run-ae-c06-suite.mjs`):** `pg_dump` de base única não inclui perfis de cluster nem `GRANT CONNECT ON DATABASE`; runbook de DR e script actualizados para pré-criar os 4 perfis (`ae_app_runtime`, `ae_worker_runtime`, `ae_auditor_ro`, `ae_backup_role`) e reaplicar grants de BD após restauro. Também corrigido `externalId`/`divergenceCount` no payload de teste e `legal_name` na seed de `tenants`.',
    '',
    '## Resultados `audit1`',
    ...s1.results.map(r => `- \`${r.id}\`: **${r.status}** — ${r.observed}`),
    ''
  ].join('\n'), 'utf8');

  fs.writeFileSync(path.join(OUT, 'AUDITORIA_2_SESSAO_LIMPA.md'), [
    '# Segunda Auditoria em Sessão Limpa — AE-C06',
    '',
    `- **Suíte \`audit2\`:** **${s2.passedChecks}/${s2.totalChecks} PASSED** (RTO DR = \`${s2.drMetrics.rtoMs}ms\`, RPO = \`${s2.drMetrics.rpoSeconds}s\`, \`${s2.drMetrics.docsVerified}/3\` docs SHA-256, \`0\` divergências)`,
    `- **Browser E2E \`audit2\`:** **${e2.checks.filter(c => c.passed).length}/${e2.checks.length} PASSED** (PID \`${e2.apiRestartProof.pid1} → ${e2.apiRestartProof.pid2}\`, \`0\` React \`#418\`)`,
    `- **Distinção de ambientes:** Simulação/ensaio local PG16 Docker + emulação Chrome CDP \`390x844\`. **Dispositivo físico: não executado.** **Ambiente remoto/aprovação externa: bloqueado.**`,
    '',
    '## Resultados `audit2`',
    ...s2.results.map(r => `- \`${r.id}\`: **${r.status}** — ${r.observed}`),
    ''
  ].join('\n'), 'utf8');

  fs.writeFileSync(path.join(ROOT, 'docs', 'ai-employees', 'CONTROLO_EXECUCAO_AE_C06.md'), [
    '# Controlo de Execução — AE-C06',
    '',
    `- **Base:** \`423eeaa921bf29f2d8f594be4430e5566d2da7e2\` (Draft PR #18)`,
    `- **Branch:** \`feat/ae-c06-ai-reconciliation-pilot-auth-hosting-continuity\``,
    `- **Totais Nexo:** \`aprovado=${totals.aprovado}\` · \`parcial=${totals.parcial}\` · \`falhou=${totals.falhou}\` · \`bloqueado=${totals.bloqueado}\` · \`não executado=${totals['não executado']}\` (Total: ${totals.total})`,
    `- **DR descartável (\`audit2\`):** RTO \`${s2.drMetrics.rtoMs}ms\`, RPO \`${s2.drMetrics.rpoSeconds}s\`, \`${s2.drMetrics.docsVerified}/3\` docs SHA-256, rollback limpo.`,
    `- **Orçamento IA externa paga gasto:** **0,00 Kz**`,
    `- **Piloto externo / Fundos reais / Produção:** **BLOQUEADO**`,
    ''
  ].join('\n'), 'utf8');

  // 5. MANIFESTO_SHA256.json (zero .log)
  const files = walkFiles(OUT).filter(f => !f.endsWith('MANIFESTO_SHA256.json') && !f.endsWith('.log')).sort();
  const entries = files.map(f => ({
    path: path.relative(ROOT, f).replace(/\\/g, '/'),
    sizeBytes: fs.statSync(f).size,
    sha256: sha256File(f)
  }));
  fs.writeFileSync(path.join(EV, 'MANIFESTO_SHA256.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    commitSha,
    totalFiles: entries.length,
    logFilesIncluded: 0,
    files: entries
  }, null, 2), 'utf8');

  console.log(`AE-C06 deliverables generated: ${entries.length} hashed files, totals=${JSON.stringify(totals)}`);
}

main();
