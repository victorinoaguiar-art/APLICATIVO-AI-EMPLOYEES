# Modelo Multiempresa — AE-01.2

- Separa identidade global (`users_rel`) de associação empresarial (`user_tenant_memberships`).
- Um utilizador (ex.: contabilista **Victorino**) pode pertencer a **Alfa (ADMIN)**, **Beta (APPROVER)** e **Gama (OPERATOR)**.
- Endpoint `POST /api/v1/auth/switch-company` revalida estado `ACTIVE` da associação e emite JWT **exclusivamente** com o papel/permissões da empresa destino (sem herança).
- Revogação em `POST /api/v1/team/memberships/:id/revoke` bloqueia imediatamente o token existente com `403 MEMBERSHIP_REVOKED`.
