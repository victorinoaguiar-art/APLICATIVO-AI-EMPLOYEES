# Diagrama Entidade-Relacionamento (Núcleo Relacional AE-01.2)

```mermaid
erDiagram
  TENANTS ||--o{ USER_TENANT_MEMBERSHIPS : possui
  USERS_REL ||--o{ USER_TENANT_MEMBERSHIPS : pertence
  TENANTS ||--o{ DEPARTMENTS : organiza
  TENANTS ||--o{ HIRED_EMPLOYEES : contrata
  TENANTS ||--o{ CONVERSATIONS : contem
  CONVERSATIONS ||--o{ CHAT_MESSAGES_REL : agrupa
  TENANTS ||--o{ TASKS_REL : executa
  TASKS_REL ||--o{ TASK_STEPS : detalha
  TASKS_REL ||--o{ DOCUMENTS : gera
  DOCUMENTS ||--o{ DOCUMENT_VERSIONS : versiona
  TENANTS ||--o{ APPROVAL_REQUESTS : controla
  APPROVAL_REQUESTS ||--o{ APPROVAL_DECISIONS : regista
  FINANCIAL_LIMIT_POLICIES ||--o{ FINANCIAL_LIMIT_RESERVATIONS : reserva
  BACKUP_RUNS ||--o{ RESTORE_VERIFICATIONS : valida
```
