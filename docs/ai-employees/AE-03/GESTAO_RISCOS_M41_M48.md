# Gestão de Riscos e Autonomia (M41–M48)

- Reutiliza integralmente `PolicyEngine`, `PersistentApprovalService`, `FinancialLimitEngine` e `EmergencySuspensionService`.
- Baixo risco (`R0–R2`) executa autonomamente; risco elevado (`R4–R5`) exige aprovação humana.
- Reversões e estornos (`M47`) preservam registo original (`original_preserved = TRUE`).
