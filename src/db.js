const { Pool, types } = require('pg');
const config = require('./config');

// Kembalikan kolom DATE sebagai string 'YYYY-MM-DD' (bukan Date lokal) agar tanggal surat tidak bergeser
types.setTypeParser(1082, (v) => v);

const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });

const query = (text, params) => pool.query(text, params);

// Jalankan fn dalam satu transaksi; rollback otomatis bila error
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* abaikan */ }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, tx };
