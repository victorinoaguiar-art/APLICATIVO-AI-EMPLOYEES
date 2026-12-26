# Matriz de Dependências (Incluindo Pré-Condições de Segurança AE-08)

> **Regra obrigatória:** Nenhum prompt funcional que execute acções autónomas, integrações externas ou delegação entre agentes pode avançar para produção sem as pré-condições de segurança do **AE-08** (`M41`, `M42`, `M43`, `M45`, `M48`).

## Grafo de Ordem Recomendada

```mermaid
flowchart LR
  AE01["AE-01 Auditoria (Concluido)"] --> AE011["AE-01.1 / AE-08 Core (M41,M42,M43,M45,M48)"]
  AE011 --> AE02["AE-02 Memoria & Especializacao (M01-M08)"]
  AE011 --> AE05["AE-05 Fila Duravel & Docs (M21-M24)"]
  AE02 --> AE03["AE-03 Multiagente (M09-M16)"]
  AE05 --> AE03
  AE011 --> AE04["AE-04 Email/WhatsApp/Excel (M17-M20)"]
  AE05 --> AE06["AE-06 BI & Proactividade (M25-M32)"]
  AE02 --> AE07["AE-07 Custos, ROI & Scorecards (M33-M40)"]
  AE04 --> AE09["AE-09 Integracoes ERP/Bancos (M49-M54)"]
  AE07 --> AE10["AE-10 Onboarding, Voz, PWA (M55-M60)"]
  AE03 --> AE11["AE-11 Validacao 500 Funcionarios"]
  AE06 --> AE11
  AE09 --> AE12["AE-12 Piloto Real & Prontidao Comercial"]
  AE10 --> AE12
  AE11 --> AE12
```

## Pré-Condições Críticas Antecipadas
- **Antes de AE-03 (Delegação multiagente):** `M41` (L0–L5 fail-closed), `M42` (limites AOA), `M43` (HITL persistente), `M45` (kill-switch global).
- **Antes de AE-04 / AE-09 (Integrações externas):** `M48` (`CredentialVault` AES-256-GCM + RLS), `M41`, `M42`, `M43`.
- **Antes de AE-06 (Proactividade):** `M24` (fila PostgreSQL + lock distribuído para não duplicar rotinas).
