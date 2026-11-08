// Membuat akun awal. Jalankan: npm run seed
// Kata sandi diambil dari SEED_PASSWORD, atau dibuat acak per akun dan ditampilkan SEKALI di layar.
// Setelah login, ubah nama/NIP/jabatan pejabat lewat menu Admin > Pengguna (dipakai di PDF surat).
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');
const { migrate } = require('./migrate');

const AKUN = [
  { username: 'admin',        nama: 'Administrator Sistem',      role: 'admin',        jabatan: 'Administrator' },
  { username: 'staf',         nama: 'Staf LPPM',                 role: 'staf',         jabatan: 'Staf LPPM' },
  { username: 'kepala.lppm',  nama: 'Nama Kepala LPPM',          role: 'kepala_lppm',  jabatan: 'Kepala LPPM',                            nip: '-' },
  { username: 'kepala.pusat', nama: 'Nama Kepala Pusat Jurnal',  role: 'kepala_pusat', jabatan: 'Kepala Pusat Pengelolaan Jurnal dan HKI', nip: '-' },
];

async function seed() {
  await migrate();
  const dibuat = [];
  for (const a of AKUN) {
    const ada = await pool.query('SELECT 1 FROM users WHERE username = $1', [a.username]);
    if (ada.rowCount) continue;
    const password = process.env.SEED_PASSWORD || crypto.randomBytes(6).toString('base64url');
    const hash = await bcrypt.hash(password, 10);
    await pool.query(
      `INSERT INTO users (username, password_hash, nama, nip, jabatan, role) VALUES ($1,$2,$3,$4,$5,$6)`,
      [a.username, hash, a.nama, a.nip || null, a.jabatan, a.role]
    );
    dibuat.push({ username: a.username, password, role: a.role });
  }
  if (!dibuat.length) console.log('Semua akun awal sudah ada. Tidak ada yang dibuat.');
  else {
    console.log('Akun dibuat (catat kata sandi ini, tidak ditampilkan lagi):');
    for (const d of dibuat) console.log(`  ${d.role.padEnd(13)} ${d.username.padEnd(14)} ${d.password}`);
  }
}

module.exports = { seed };

if (require.main === module) {
  seed().then(() => pool.end()).catch((e) => { console.error('Seed gagal:', e.message); process.exit(1); });
}
