# Guia Completo de Deploy — Hetzner Cloud (VPS Europa) + Coolify / Docker + Caddy

Este guia coloca a **Plataforma de Funcionários de IA** em produção 24/7 com **PostgreSQL 16 persistente**, **HTTPS automático (Let's Encrypt)** e **custo previsível (~$8–$18/mês)**.

---

## 1. Criar a VPS na Hetzner Cloud

1. Crie conta em [https://console.hetzner.cloud](https://console.hetzner.cloud) e crie um novo projecto (ex.: `ai-employees-prod`).
2. Clique em **Add Server**:
   - **Localização:** `Falkenstein (fsn1)` ou `Nuremberg (nbg1)` (Europa — óptima latência para Angola/África e Europa, ~110–150 ms).
   - **Sistema Operativo:** `Ubuntu 24.04 LTS`.
   - **Plano recomendado:**
     - **Mais económico:** `CAX21` (ARM, 4 vCPU / 8 GB RAM / 80 GB NVMe) — ~**$8–$10/mês**.
     - **Máxima compatibilidade x86:** `CPX31` (AMD, 4 vCPU / 8 GB RAM / 160 GB NVMe) — ~**$15–$18/mês**.
   - **Networking:** IPv4 público activo.
   - **Backups:** activar **Backups automáticos Hetzner** (+20%, ~$2–$3/mês — altamente recomendado).
   - **SSH Key:** adicione a sua chave SSH pública para login seguro sem palavra-passe.
3. No menu **Firewalls** da Hetzner, permita apenas entrada nas portas:
   - `22/TCP` (SSH)
   - `80/TCP` (HTTP / Let's Encrypt)
   - `443/TCP` (HTTPS)
   - *(Opcional se usar Coolify)*: `8000/TCP` apenas para o primeiro acesso ao painel Coolify (depois pode fechar e aceder pelo próprio domínio HTTPS do Coolify).

---

## 2. Configurar o Domínio (DNS)

No seu fornecedor de DNS (Cloudflare, Namecheap, etc.), crie um registo **A**:

- **Nome:** `app` (ou `@` para o domínio raiz)
- **Valor:** `IP_PUBLICO_DA_SUA_VPS_HETZNER`
- **TTL:** Auto / 300 s

Se usar **Coolify** com domínios separados, crie também:
- **Nome:** `api` → mesmo `IP_PUBLICO_DA_SUA_VPS_HETZNER`

> **Dica:** com `NEXT_PUBLIC_API_URL=SAME_ORIGIN` (já suportado nativamente em `apps/web/lib/apiClient.ts`), o browser chama `/api/v1/...` no **mesmo domínio HTTPS** da aplicação (`https://app.seudominio.ao/api/v1/...`), eliminando problemas de CORS.

---

## 3. Caminho A — Coolify (Recomendado: painel visual + auto-deploy do GitHub)

### 3.1. Instalar o Coolify na VPS
Ligue-se via SSH (`ssh root@IP_DA_VPS`) e execute:

```bash
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash
```

Aguarde 2–3 minutos e aceda a `http://IP_DA_VPS:8000` para criar o seu utilizador administrador.

### 3.2. Ligar ao Repositório GitHub
1. No Coolify: **Projects → Add New Project → Add Resource → Private/Public Repository (GitHub App)**.
2. Seleccione o repositório: `victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES`, branch `master`.
3. **Build Pack:** seleccione **Docker Compose**.
4. **Docker Compose Location:** `docker-compose.prod.yml`.

### 3.3. Configurar Variáveis de Ambiente no Coolify
Gere segredos fortes no terminal da VPS (nunca reutilize segredos de teste):

```bash
openssl rand -hex 32   # para AUTH_SECRET
openssl rand -hex 32   # para JWT_SECRET
openssl rand -hex 24   # para POSTGRES_PASSWORD
```

Defina no painel **Environment Variables** do Coolify:

| Variável | Valor |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `ALLOW_TEST_TOKEN_ISSUER` | `false` |
| `NEXT_PUBLIC_API_URL` | `SAME_ORIGIN` (ou `https://api.seudominio.ao` se separar domínios) |
| `CORS_ALLOWED_ORIGINS` | `https://app.seudominio.ao` |
| `POSTGRES_USER` | `ai_employee` |
| `POSTGRES_DB` | `ai_employee_db` |
| `POSTGRES_PASSWORD` | *(segredo gerado)* |
| `AUTH_SECRET` | *(segredo gerado >= 32 chars)* |
| `JWT_SECRET` | *(segredo gerado >= 32 chars)* |
| `GEMINI_API_KEY` | *(sua chave real do Google AI Studio)* |
| `LLM_FETCH_TIMEOUT_MS` | `30000` |

*(Opcional quando activar canais externos)*: `RESEND_API_KEY`, `EMAIL_FROM`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.

### 3.4. Configurar Domínio e Deploy
- No serviço **`web`**, configure o domínio `https://app.seudominio.ao` (porta `3001`).
- No serviço **`api`**, configure `https://app.seudominio.ao/api` (porta `4000`) — ou `https://api.seudominio.ao` (se optar por subdomínio separado, defina `NEXT_PUBLIC_API_URL=https://api.seudominio.ao`).
- Clique em **Deploy**. O Coolify compila as imagens, sobe o PostgreSQL 16, gera o certificado SSL automaticamente e activa **auto-deploy a cada merge no `master`**.

---

## 4. Caminho B — Docker Compose + Caddy (Sem painel, ultra-leve)

Se preferir gerir directamente via SSH sem instalar o Coolify:

```bash
# 1. Instalar Docker (Ubuntu 24.04)
curl -fsSL https://get.docker.com | sh

# 2. Clonar o repositório
git clone https://github.com/victorinoaguiar-art/APLICATIVO-AI-EMPLOYEES.git /opt/ai-employees
cd /opt/ai-employees

# 3. Criar ficheiro .env de produção (NUNCA enviar ao Git!)
cp .env.production.example .env
nano .env
```

Garanta no `.env`:
- `APP_DOMAIN=app.seudominio.ao`
- `NEXT_PUBLIC_API_URL=SAME_ORIGIN`
- `CORS_ALLOWED_ORIGINS=https://app.seudominio.ao`
- `POSTGRES_PASSWORD`, `AUTH_SECRET`, `JWT_SECRET` e `GEMINI_API_KEY` reais.

```bash
# 4. Arrancar stack completa com HTTPS automático via Caddy
docker compose -f docker-compose.prod.yml --profile standalone-caddy up -d --build
```

O Caddy emite automaticamente o certificado Let's Encrypt para `APP_DOMAIN` e encaminha `/api/*` para a API (`:4000`) e o restante para o Next.js (`:3001`).

### Actualizações futuras (Caminho B)
```bash
cd /opt/ai-employees
git pull origin master
docker compose -f docker-compose.prod.yml --profile standalone-caddy up -d --build
```

---

## 5. Backups Automáticos do PostgreSQL

- **No Coolify:** active **Scheduled Backups** directamente no recurso `postgres` (diário, retenção de 14 dias; pode enviar também para S3/Backblaze B2).
- **No Caminho B (Caddy):**

```bash
chmod +x /opt/ai-employees/deploy/hetzner/backup-postgres.sh
crontab -e
# Adicione esta linha (executa todos os dias às 03:00 UTC):
0 3 * * * cd /opt/ai-employees && ./deploy/hetzner/backup-postgres.sh >> /var/log/ai-employees-backup.log 2>&1
```

Os backups ficam comprimidos em `/opt/backups/ai-employees/*.sql.gz` com ficheiro `.sha256` de integridade e rotação automática de 14 dias.

---

## 6. Checklist Pós-Deploy

1. Verificar saúde da API e PostgreSQL:
   ```bash
   curl -s https://app.seudominio.ao/api/v1/health | head -c 500
   ```
   Confirmar `"status":"HEALTHY"`, `"mode":"postgresql"`, `"tablesCount":28`, `"llmConfigured":true`.
2. Abrir `https://app.seudominio.ao` no browser e clicar em **Criar Conta** para provisionar a primeira empresa e o utilizador `ADMIN`.
3. No **Dashboard**, clicar em **Carregar Pack Angola & CPLP** e testar **Testar Empresa Modelo (60s)**.
4. Abrir **Estúdio de Documentos → Pré-visualização**, descarregar o **PDF timbrado** e confirmar o **Selo de Rastreabilidade e Integridade**.
5. Confirmar que `POST /api/v1/auth/token` devolve `403 PUBLIC_TOKEN_ISSUER_DISABLED` e que o login de teste local não está disponível em produção.
