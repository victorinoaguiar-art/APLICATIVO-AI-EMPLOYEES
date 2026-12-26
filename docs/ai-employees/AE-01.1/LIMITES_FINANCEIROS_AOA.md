# Limites Financeiros Configuráveis em AOA (`RSK-04`)

- **Serviço:** `packages/approvals/src/FinancialLimitEngine.ts`
- **Tabelas:** `financial_limit_policies`, `financial_limit_reservations`, `fx_conversion_policies`

## Eliminação do Limite Fixo `EUR 1 000`

O limite fixo em moeda estrangeira foi removido do `PolicyEngine`. Nenhuma operação financeira é aprovada com base em câmbio arbitrário ou conversão automática de EUR para AOA.

## Requisitos de Precisão e Fuso Horário

- **Armazenamento e cálculo:** `BIGINT` em **cêntimos** (ex.: `1 000 000,00 Kz = 100000000n`), usando exclusivamente aritmética `BigInt` — zero ponto flutuante binário em cálculos persistidos.
- **Formato monetário PT-PT / Angola:** `1 000,00 Kz`, `250 000,00 Kz`, `1 000 000,00 Kz`, `15 840 000,00 Kz`.
- **Fuso horário de referência:** `Africa/Luanda` (`UTC+1`) para chaves de período diário, semanal e mensal (`T59`).
- **Valores negativos ou inválidos:** rejeitados imediatamente (`T44–T45`).
- **Moeda estrangeira:** requer política explícita activa em `fx_conversion_policies` com taxa, fonte e validade; na ausência, a operação é bloqueada (`T58`).

## Âmbitos Configuráveis

1. Empresa (`TENANT`)
2. Departamento (`DEPARTMENT`)
3. Funcionário digital (`EMPLOYEE`)
4. Utilizador (`USER`)
5. Tipo de operação (`OPERATION_TYPE`)
6. Beneficiário (`BENEFICIARY`)

Tectos suportados: unitário (por operação), diário, semanal e mensal. Limites exactos testados em `T41–T43`: `249 999,99 Kz` (ok), `250 000,00 Kz` (ok) e `250 000,01 Kz` (bloqueado).
