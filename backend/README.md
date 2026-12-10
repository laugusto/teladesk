# TelaDesk — Backend

Backend de autenticação do TelaDesk (compartilhamento de tela P2P).
Node 20 + Express + Postgres 18. O front-end estático continua em `index.html`
na raiz do repositório (GitHub Pages).

## O que faz

- Cadastro com senha (bcrypt) + verificação de e-mail por código de 6 dígitos
  (válido por 10 minutos, no máximo 5 tentativas; só o hash do código é guardado).
- Login com sessão opaca (token aleatório, só o hash é guardado, expira em 1 dia (24 horas)).
- `GET /health` para o health check do Coolify.

## Arquivos

| Arquivo | Papel |
| --- | --- |
| `server.js` | App Express, rotas de auth, rate limiting e CORS. Aplica as migrations antes de ouvir. |
| `db.js` | Pool `pg` a partir de `DATABASE_URL`. |
| `mailer.js` | Envio do código via Gmail SMTP (nodemailer). |
| `migrations.sql` | Tabelas `users`, `verification_codes`, `sessions`. |
| `migrate.js` | Executa `migrations.sql` (`npm run migrate`). |
| `Dockerfile` | Imagem `node:20-alpine`, porta 3000. |

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `DATABASE_URL` | sim | URL do Postgres. Ex.: `postgres://teladesk_prod:SENHA@y9ywfavfvqaop9yw8vmblxzo:5432/teladesk_prod` (host interno na rede Coolify). Configure no Coolify — nunca no código. |
| `GMAIL_USER` | não* | E-mail remetente dos códigos (ex.: `leandro.ads@gmail.com`). |
| `GMAIL_APP_PASSWORD` | não* | Senha de app do Gmail (16 caracteres, gerada em myaccount.google.com → Segurança → Senhas de app). |
| `PORT` | não | Porta HTTP. Padrão: `3000`. |
| `CORS_ORIGIN` | não | Origens permitidas, separadas por vírgula. Padrão: `https://laugusto.github.io`. Adicione o domínio público do backend no Coolify. |
| `SESSION_SECRET` | recomendado | Segredo aleatório e longo, usado como chave HMAC dos hashes de código e token. Gere no Coolify (ex.: `openssl rand -hex 32`). Sem ele, o backend usa um segredo efêmero e as sessões não sobrevivem a restarts. |
| `PGSSL` | não | `true` só se o Postgres exigir SSL (não é o caso na rede interna do Coolify). |

\* **Sem `GMAIL_USER`/`GMAIL_APP_PASSWORD`, o backend entra em modo fallback
de desenvolvimento:** o código de verificação é registrado no log do servidor
e a resposta HTTP apenas informa que o e-mail não está configurado — o código
nunca é devolvido na resposta HTTP.

## Rodar localmente

```bash
cd backend
cp .env.example .env   # preencha DATABASE_URL (e o Gmail, se for testar o envio)
npm install
npm start              # aplica as migrations e ouve em :3000
```

## Endpoints

| Método | Rota | Corpo / header | Resposta |
| --- | --- | --- | --- |
| GET | `/health` | — | `{ status: "ok", ... }` |
| POST | `/auth/register` | `{ nome, email, senha }` | `201` — conta criada, código enviado (ou registrado no log se o e-mail não estiver configurado). `409` se o e-mail já tiver conta verificada. |
| POST | `/auth/send-code` | `{ email }` | `200` — novo código (invalida os anteriores). Resposta genérica se o e-mail não existir. Máx. 5/h por IP. |
| POST | `/auth/verify-code` | `{ email, code }` | `200` — e-mail verificado (`verified_at` + `used_at` marcados). Máx. 5 tentativas por código. |
| POST | `/auth/login` | `{ email, senha }` | `200` — `{ token, expiresAt, user }`. Só funciona com `verified_at` preenchido. `403` se o e-mail não foi verificado. |
| POST | `/auth/logout` | `{ token }` | `200` — sessão encerrada. |
| GET | `/auth/me` | `Authorization: Bearer <token>` | `200` — dados do usuário da sessão. |

Validação de entrada em todas as rotas (nome ≥ 2 caracteres, e-mail válido,
senha ≥ 8 caracteres, código com 6 dígitos). Rate limiting global
(300 req/15 min) e mais rígido nas rotas de auth (30 req/15 min).

## Deploy no Coolify

1. Crie o serviço a partir deste repositório, com **Root Directory / Build
   Context em `backend/`** (o `Dockerfile` está lá) e porta `3000`.
2. Configure as variáveis de ambiente acima no serviço.
3. Conecte o banco `teladesk-db-prod` ao serviço (ou cole a `DATABASE_URL`
   interna) e gere o `SESSION_SECRET`.
4. O container aplica as migrations sozinho na inicialização
   (`node server.js` → `migrate()` → `listen`).
5. Health check: `GET /health`.

> Não existe GitHub Actions neste repositório — o deploy é feito pelo Coolify
> a partir da branch `main`.
