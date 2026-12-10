// Pool de conexão Postgres (DATABASE_URL).
// DATABASE_URL vem de variável de ambiente (Coolify / .env em dev).
// Nunca colocar credencial neste arquivo.
require('dotenv').config();
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.warn('[db] DATABASE_URL não definida — o backend não conseguirá falar com o Postgres.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Coolify / Postgres interno: SSL não é necessário dentro da rede coolify.
  // Se o banco exigir SSL (ex.: provedor externo), ative com PGSSL=true.
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => {
  console.error('[db] erro inesperado no pool:', err.message);
});

module.exports = { pool };
