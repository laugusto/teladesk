-- TelaDesk — migrations iniciais
-- Executado por migrate.js na inicialização do servidor.
-- Compatível com Postgres 18.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Usuários
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  verified_at   timestamptz
);

-- Códigos de verificação de e-mail (só o hash do código é guardado)
CREATE TABLE IF NOT EXISTS verification_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  email      text NOT NULL,
  code_hash  text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts   int NOT NULL DEFAULT 0,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verification_codes_email
  ON verification_codes (email, created_at DESC);

-- Finalidade do código: 'verify' (verificação de e-mail) ou 'reset'
-- (recuperação de senha). Códigos antigos são todos de verificação.
-- Idempotente: roda a cada inicialização via migrate.js.
ALTER TABLE verification_codes
  ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'verify';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'verification_codes_purpose_check'
  ) THEN
    ALTER TABLE verification_codes
      ADD CONSTRAINT verification_codes_purpose_check
      CHECK (purpose IN ('verify', 'reset'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_verification_codes_email_purpose
  ON verification_codes (email, purpose, created_at DESC);

-- Sessões (token opaco; só o hash do token é guardado)
CREATE TABLE IF NOT EXISTS sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash
  ON sessions (token_hash);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id
  ON sessions (user_id);

-- Sessões existentes (criadas com TTL de 7 dias) passam a expirar em no
-- máximo 1 dia a partir de agora (mudança de TTL 7d -> 1d, dez/2026).
-- Idempotente: roda a cada inicialização via migrate.js.
UPDATE sessions
  SET expires_at = LEAST(expires_at, now() + interval '1 day')
  WHERE expires_at > now() + interval '1 day';
