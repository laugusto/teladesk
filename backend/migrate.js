// Executa migrations.sql no Postgres (DATABASE_URL).
// Rodado automaticamente na inicialização do server.js e também via:
//   npm run migrate
const fs = require('fs');
const path = require('path');
const { pool } = require('./db');

async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'migrations.sql'), 'utf8');
  await pool.query(sql);
  console.log('[migrate] migrations aplicadas com sucesso.');
}

if (require.main === module) {
  migrate()
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[migrate] falha ao aplicar migrations:', err);
      process.exit(1);
    });
}

module.exports = { migrate };
