# Relatório de Testes Reais no Navegador (Google Chrome Headless CDP + `next start`)

- **`D56` — Painel DADOS, BACKUPS E RECUPERAÇÃO:** **APROVADO** — Áreas A–K renderizadas para SUPER_ADMIN; ADMIN local isolado (scope=TENANT) e bloqueado 403 em backups globais.
- **`D57` — Chat & Aprovação pela UI Real:** **APROVADO** (27 etapas, modo `TEST_DETERMINISTIC_CONTROLLED`) — Mensagem enviada no textarea real + botão Enviar real + sessão de aprovador separada clicou Detalhe e Aprovar na UI + recuperação confirmada após F5 real.
- **`D58` — 11 Separadores do Centro de Controlo:** **APROVADO** (11/11) — 11/11 separadores verificados com interacção real (incl. edição de limite, filtro auditoria e reconciliação executada).
- **`D59` — Hidratação React `#418`:** **APROVADO** — 13 carregamentos/reloads, **0 ocorrências**.

## Resoluções Verificadas
| Resolução | Mobile | Overflow Horizontal |
|---|---|---|
| `1920x1080` | Não | Não |
| `1440x900` | Não | Não |
| `1280x800` | Não | Não |
| `390x844` | Sim | Não |
| `360x800` | Sim | Não |
