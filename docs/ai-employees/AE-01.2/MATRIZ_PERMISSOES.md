# Matriz de Permissões — AE-01.2

| Recurso | OPERATOR | APPROVER | AUDITOR | ADMIN (Local) | SUPER_ADMIN |
|---|---|---|---|---|---|
| Dados próprios da empresa (RLS) | Leitura/Escrita | Leitura/Escrita | Leitura | Gestão empresa | Global |
| Dados de outra empresa | Bloqueado (RLS) | Bloqueado (RLS) | Bloqueado (RLS) | Bloqueado (RLS) | Permitido (auditado) |
| Aprovações HITL | Não | Sim (não-próprias) | Leitura | Sim (SoD) | Sim (SoD) |
| `/data-admin/overview` | 403 | 403 | 403 | Próprio `tenantId` | Global |
| `/data-admin/backups*` | 403 | 403 | 403 | 403 | Permitido |
| `/data-admin/restores/execute` | 403 | 403 | 403 | 403 | **Bloqueado na UI** |
