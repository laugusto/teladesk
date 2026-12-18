// TelaDesk — backend de autenticação
// Express + Postgres. Sessões opacas (token aleatório, só o hash é guardado).
// Códigos de verificação de 6 dígitos por e-mail (só o hash é guardado).
//
// Ordem de inicialização: aplica as migrations e só depois começa a ouvir.
// Variáveis de ambiente: ver .env.example e README.md.
require('dotenv').config();

const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcrypt');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const { pool } = require('./db');
const { migrate } = require('./migrate');
const {
  sendVerificationCode,
  sendPasswordResetCode,
  sendPasswordChangedConfirmation,
  isConfigured: mailConfigured,
} = require('./mailer');

const app = express();
// Atrás do proxy do Coolify (Traefik): confiar em 1 salto para o
// express-rate-limit enxergar o IP real via X-Forwarded-For sem erro
// de validação (ERR_ERL_UNEXPECTED_X_FORWARDED_FOR).
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 3000);

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------

// Origens permitidas (lista separada por vírgula). Padrão: GitHub Pages do
// projeto. O domínio do Coolify deve ser adicionado em CORS_ORIGIN no deploy.
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN || 'https://laugusto.github.io')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// O TelaDesk também roda dentro do espaço da Muse: lá a página fica num
// iframe isolado, cuja origem é "null" (origem opaca) ou um endereço
// *.muse.ai. Sem liberar essas origens, o navegador bloqueia todas as
// chamadas de autenticação vindas do espaço (foi o erro "Não foi possível
// conectar ao servidor de autenticação" ao acessar pelo espaço).
// A autenticação usa token Bearer (sem cookies), então liberar a origem
// opaca e o domínio da Muse não expõe sessões de outros sites.
function isAllowedOrigin(origin) {
  if (!origin) return true; // sem Origin: curl, health check interno etc.
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (origin === 'null') return true; // iframe isolado (sandbox) do espaço
  try {
    const host = new URL(origin).hostname;
    if (host === 'muse.ai' || host.endsWith('.muse.ai')) return true;
  } catch (e) { /* origem malformada: cai para a lista explícita */ }
  return false;
}

app.use(helmet());
app.use(express.json({ limit: '100kb' }));
app.use(
  cors({
    origin(origin, cb) {
      if (isAllowedOrigin(origin)) return cb(null, true);
      return cb(new Error('Origem não permitida pelo CORS'));
    },
  }),
);

// Rate limiting global (proteção básica contra abuso)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas requisições. Tente novamente em alguns minutos.' },
});
app.use(globalLimiter);

// Rate limiting mais rígido para rotas de autenticação
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.' },
});

// Limite extra para (re)envio de código: no máximo 5 por hora por IP
const sendCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Limite de reenvio de código atingido. Tente novamente em 1 hora.' },
});

// ---------------------------------------------------------------------------
// Constantes e helpers
// ---------------------------------------------------------------------------

const CODE_TTL_MINUTES = 10;
const CODE_MAX_ATTEMPTS = 5;
const SESSION_TTL_DAYS = 1; // Sessões duram 1 dia (24h).
const BCRYPT_ROUNDS = 12;

// Segredo usado como chave HMAC para os hashes de código e de token.
// Gerar um valor aleatório no Coolify (SESSION_SECRET). Se ausente, usa um
// segredo efêmero gerado na inicialização (sessões/códigos não sobrevivem
// a um restart) e registra um aviso no log.
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn(
    '[auth] SESSION_SECRET não definido — usando segredo efêmero. ' +
    'Defina SESSION_SECRET no Coolify para sessões persistentes entre restarts.',
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_RE.test(email.trim().toLowerCase());
}

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

// Regra da nova senha na recuperação: mín. 8 caracteres, com letras e números.
function isValidNewPassword(senha) {
  return (
    typeof senha === 'string' &&
    senha.length >= 8 &&
    /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(senha) &&
    /\d/.test(senha)
  );
}

function generateCode() {
  // Código numérico de 6 dígitos (100000–999999).
  return String(crypto.randomInt(100000, 1000000));
}

function hashValue(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// ---------------------------------------------------------------------------
// Lógica de códigos de verificação
// ---------------------------------------------------------------------------

// purpose: 'verify' (verificação de e-mail) ou 'reset' (recuperação de
// senha). Um código só vale para a finalidade para a qual foi emitido:
// verify-code só aceita 'verify' e reset-password só aceita 'reset'.
async function issueCode(userId, email, purpose = 'verify') {
  // Invalida códigos anteriores ainda não usados deste e-mail e finalidade.
  await pool.query(
    `UPDATE verification_codes SET used_at = now()
     WHERE email = $1 AND purpose = $2 AND used_at IS NULL`,
    [email, purpose],
  );

  const code = generateCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000);

  await pool.query(
    `INSERT INTO verification_codes (user_id, email, code_hash, expires_at, purpose)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, email, hashValue(code), expiresAt, purpose],
  );

  const result =
    purpose === 'reset'
      ? await sendPasswordResetCode(email, code)
      : await sendVerificationCode(email, code);
  return result;
}

// Busca o código mais recente de uma finalidade e valida uso/expiração/
// tentativas/hash. Devolve { record } ou { status, error }.
async function checkCode(email, code, purpose) {
  const found = await pool.query(
    `SELECT id, user_id, code_hash, expires_at, attempts, used_at
     FROM verification_codes
     WHERE email = $1 AND purpose = $2
     ORDER BY created_at DESC
     LIMIT 1`,
    [email, purpose],
  );

  if (found.rows.length === 0) {
    return { status: 400, error: 'Nenhum código encontrado para este e-mail. Peça um novo código.' };
  }

  const record = found.rows[0];

  if (record.used_at) {
    return { status: 400, error: 'Este código já foi usado. Peça um novo código.' };
  }
  if (new Date(record.expires_at) < new Date()) {
    return { status: 400, error: 'Código expirado. Peça um novo código.' };
  }
  if (record.attempts >= CODE_MAX_ATTEMPTS) {
    return { status: 429, error: 'Muitas tentativas com este código. Peça um novo código.' };
  }

  // Compara em tempo constante para não vazar informação por timing.
  const expected = Buffer.from(record.code_hash, 'hex');
  const actual = Buffer.from(hashValue(code), 'hex');
  const matches =
    expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (!matches) {
    const updated = await pool.query(
      'UPDATE verification_codes SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts',
      [record.id],
    );
    const remaining = CODE_MAX_ATTEMPTS - updated.rows[0].attempts;
    return {
      status: 400,
      error:
        remaining > 0
          ? `Código incorreto. Restam ${remaining} tentativa(s).`
          : 'Código incorreto. Limite de tentativas atingido — peça um novo código.',
    };
  }

  return { record };
}

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'teladesk-backend', mailConfigured: mailConfigured() });
});

// POST /auth/register { nome, email, senha }
app.post(
  '/auth/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { nome, email, senha } = req.body || {};

    if (typeof nome !== 'string' || nome.trim().length < 2) {
      return res.status(400).json({ error: 'Informe um nome com ao menos 2 caracteres.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    if (typeof senha !== 'string' || senha.length < 8) {
      return res.status(400).json({ error: 'A senha deve ter ao menos 8 caracteres.' });
    }

    const cleanEmail = normalizeEmail(email);
    const existing = await pool.query('SELECT id, verified_at FROM users WHERE email = $1', [cleanEmail]);

    if (existing.rows.length > 0) {
      const user = existing.rows[0];
      if (user.verified_at) {
        return res.status(409).json({ error: 'Já existe uma conta com este e-mail. Faça login.' });
      }
      // Conta criada mas não verificada: reenvia um novo código.
      const result = await issueCode(user.id, cleanEmail);
      return res.status(200).json({
        message: result.configured
          ? 'Conta já existia e ainda não foi verificada. Enviamos um novo código para o seu e-mail.'
          : 'Conta já existia e ainda não foi verificada. O e-mail ainda não está configurado no servidor — o código foi registrado no log do servidor.',
        email: cleanEmail,
        emailConfigured: result.configured,
      });
    }

    const passwordHash = await bcrypt.hash(senha, BCRYPT_ROUNDS);
    const created = await pool.query(
      'INSERT INTO users (nome, email, password_hash) VALUES ($1, $2, $3) RETURNING id, nome, email, created_at',
      [nome.trim(), cleanEmail, passwordHash],
    );

    const result = await issueCode(created.rows[0].id, cleanEmail);

    return res.status(201).json({
      message: result.configured
        ? 'Conta criada. Enviamos um código de verificação de 6 dígitos para o seu e-mail (válido por 10 minutos).'
        : 'Conta criada, mas o e-mail ainda não está configurado no servidor — o código de verificação foi registrado no log do servidor.',
      email: cleanEmail,
      emailConfigured: result.configured,
    });
  }),
);

// POST /auth/send-code { email }
app.post(
  '/auth/send-code',
  authLimiter,
  sendCodeLimiter,
  asyncHandler(async (req, res) => {
    const { email } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }

    const cleanEmail = normalizeEmail(email);
    const found = await pool.query('SELECT id FROM users WHERE email = $1', [cleanEmail]);

    // Resposta genérica para não revelar se o e-mail existe.
    if (found.rows.length === 0) {
      return res.json({ message: 'Se o e-mail estiver cadastrado, um novo código foi enviado.' });
    }

    const result = await issueCode(found.rows[0].id, cleanEmail);

    return res.json({
      message: result.configured
        ? 'Novo código enviado para o seu e-mail (válido por 10 minutos). Os códigos anteriores foram invalidados.'
        : 'Novo código gerado, mas o e-mail ainda não está configurado no servidor — o código foi registrado no log do servidor.',
      emailConfigured: result.configured,
    });
  }),
);

// POST /auth/verify-code { email, code }
app.post(
  '/auth/verify-code',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email, code } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      return res.status(400).json({ error: 'Informe o código de 6 dígitos.' });
    }

    const cleanEmail = normalizeEmail(email);
    const cleanCode = code.trim();

    // Só códigos de verificação ('verify'); código de recuperação não serve aqui.
    const checked = await checkCode(cleanEmail, cleanCode, 'verify');
    if (!checked.record) {
      return res.status(checked.status).json({ error: checked.error });
    }
    const record = checked.record;

    await pool.query('UPDATE verification_codes SET used_at = now() WHERE id = $1', [record.id]);
    await pool.query(
      'UPDATE users SET verified_at = COALESCE(verified_at, now()) WHERE id = $1',
      [record.user_id],
    );

    return res.json({ message: 'E-mail verificado com sucesso. Você já pode fazer login.' });
  }),
);

// POST /auth/forgot-password { email }
// Resposta genérica idêntica exista ou não a conta (não vaza existência).
// Só envia código se a conta existir E estiver verificada: conta não
// verificada ainda não fez login, então o caminho dela é o código de
// verificação (send-code), não a recuperação de senha.
app.post(
  '/auth/forgot-password',
  authLimiter,
  sendCodeLimiter,
  asyncHandler(async (req, res) => {
    const { email } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }

    const cleanEmail = normalizeEmail(email);
    const found = await pool.query(
      'SELECT id, verified_at FROM users WHERE email = $1',
      [cleanEmail],
    );

    if (found.rows.length > 0 && found.rows[0].verified_at) {
      await issueCode(found.rows[0].id, cleanEmail, 'reset');
    }

    return res.json({
      message:
        'Se o e-mail estiver cadastrado e verificado, enviamos um código de recuperação de 6 dígitos (válido por 10 minutos).',
    });
  }),
);

// POST /auth/reset-password { email, code, novaSenha }
// (aceita também password/senha como alias de novaSenha)
// Valida o código 'reset' (hash, expiração, tentativas, uso único), troca
// a senha (bcrypt) e invalida TODAS as sessões do usuário.
app.post(
  '/auth/reset-password',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const { email, code } = body;
    const novaSenha = body.novaSenha ?? body.password ?? body.senha;

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Informe um e-mail válido.' });
    }
    if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      return res.status(400).json({ error: 'Informe o código de 6 dígitos.' });
    }
    if (!isValidNewPassword(novaSenha)) {
      return res.status(400).json({
        error: 'A nova senha deve ter ao menos 8 caracteres, com letras e números.',
      });
    }

    const cleanEmail = normalizeEmail(email);
    const cleanCode = code.trim();

    // Só códigos de recuperação ('reset'); código de verificação não serve aqui.
    const checked = await checkCode(cleanEmail, cleanCode, 'reset');
    if (!checked.record) {
      return res.status(checked.status).json({ error: checked.error });
    }
    const record = checked.record;

    const userFound = await pool.query(
      'SELECT id, verified_at FROM users WHERE id = $1',
      [record.user_id],
    );
    if (userFound.rows.length === 0 || !userFound.rows[0].verified_at) {
      return res.status(400).json({ error: 'Não foi possível redefinir a senha. Peça um novo código.' });
    }

    const passwordHash = await bcrypt.hash(novaSenha, BCRYPT_ROUNDS);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Uso único: só marca como usado se ainda estiver livre.
      const used = await client.query(
        'UPDATE verification_codes SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id',
        [record.id],
      );
      if (used.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Este código já foi usado. Peça um novo código.' });
      }
      await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [
        passwordHash,
        record.user_id,
      ]);
      // Invalida qualquer outro código de recuperação pendente.
      await client.query(
        `UPDATE verification_codes SET used_at = now()
         WHERE user_id = $1 AND purpose = 'reset' AND used_at IS NULL`,
        [record.user_id],
      );
      // Invalida TODAS as sessões existentes do usuário.
      await client.query('DELETE FROM sessions WHERE user_id = $1', [record.user_id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    // Confirmação por e-mail (best-effort): disparada após o COMMIT, sem
    // bloquear a resposta. Falha no envio NÃO desfaz nem quebra a
    // redefinição — fica só no log do servidor, sem dados sensíveis.
    Promise.resolve()
      .then(() => sendPasswordChangedConfirmation(cleanEmail))
      .then((result) => {
        if (result && result.sent) {
          console.log(
            `[auth] e-mail de confirmação de senha alterada enviado para ${cleanEmail}`,
          );
        } else {
          console.warn(
            '[auth] e-mail de confirmação de senha alterada não enviado para ' +
              `${cleanEmail} (configured=${Boolean(result && result.configured)})`,
          );
        }
      })
      .catch((err) => {
        console.error(
          '[auth] falha ao enviar e-mail de confirmação de senha alterada:',
          err && err.message ? err.message : 'erro desconhecido',
        );
      });

    return res.json({
      message: 'Senha redefinida com sucesso. Faça login com a nova senha.',
    });
  }),
);

// POST /auth/login { email, senha }
app.post(
  '/auth/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email, senha } = req.body || {};

    if (!isValidEmail(email) || typeof senha !== 'string' || senha.length === 0) {
      return res.status(400).json({ error: 'Informe e-mail e senha.' });
    }

    const cleanEmail = normalizeEmail(email);
    const found = await pool.query(
      'SELECT id, nome, email, password_hash, verified_at FROM users WHERE email = $1',
      [cleanEmail],
    );

    // Mensagem genérica para não revelar se o e-mail existe.
    if (found.rows.length === 0) {
      return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }

    const user = found.rows[0];

    if (!user.verified_at) {
      return res
        .status(403)
        .json({ error: 'E-mail ainda não verificado. Informe o código enviado para o seu e-mail.' });
    }

    const passwordOk = await bcrypt.compare(senha, user.password_hash);
    if (!passwordOk) {
      return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }

    const token = generateToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
    await pool.query(
      'INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, hashValue(token), expiresAt],
    );

    return res.json({
      message: 'Login realizado com sucesso.',
      token,
      expiresAt: expiresAt.toISOString(),
      user: { id: user.id, nome: user.nome, email: user.email },
    });
  }),
);

// POST /auth/logout { token }
app.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    const { token } = req.body || {};
    if (typeof token === 'string' && token.length > 0) {
      await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashValue(token)]);
    }
    return res.json({ message: 'Sessão encerrada.' });
  }),
);

// GET /auth/me — header Authorization: Bearer <token>
app.get(
  '/auth/me',
  asyncHandler(async (req, res) => {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Token não informado.' });
    }

    const found = await pool.query(
      `SELECT s.expires_at, u.id, u.nome, u.email, u.verified_at, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1`,
      [hashValue(token)],
    );

    if (found.rows.length === 0) {
      return res.status(401).json({ error: 'Token inválido.' });
    }

    const session = found.rows[0];
    if (new Date(session.expires_at) < new Date()) {
      await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashValue(token)]);
      return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    }

    return res.json({
      user: {
        id: session.id,
        nome: session.nome,
        email: session.email,
        verifiedAt: session.verified_at,
        createdAt: session.created_at,
      },
    });
  }),
);

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

app.use((req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

app.use((err, req, res, next) => {
  if (err && err.message === 'Origem não permitida pelo CORS') {
    return res.status(403).json({ error: err.message });
  }
  console.error('[server] erro:', err && err.message ? err.message : err);
  return res.status(500).json({ error: 'Erro interno do servidor.' });
});

// ---------------------------------------------------------------------------
// Inicialização: aplica migrations e só então começa a ouvir.
// ---------------------------------------------------------------------------

async function start() {
  await migrate();
  app.listen(PORT, () => {
    console.log(`[server] TelaDesk backend ouvindo na porta ${PORT}`);
    console.log(`[server] CORS permitido para: ${ALLOWED_ORIGINS.join(', ')}`);
    console.log(`[server] E-mail configurado: ${mailConfigured() ? 'sim' : 'NÃO (modo fallback: código vai para o log)'}`);
  });
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[server] falha ao iniciar:', err);
    process.exit(1);
  });
}

module.exports = { app };
