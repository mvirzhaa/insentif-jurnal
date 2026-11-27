// Tes integrasi alur lengkap terhadap PostgreSQL sungguhan.
// Jalankan: createdb insentif_jurnal_test (atau set TEST_DATABASE_URL) lalu npm test
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://insentif:insentif_dev@localhost:5432/insentif_jurnal_test';
process.env.RATE_LIMIT_LOGIN = '1000';
process.env.RATE_LIMIT_CEK = '1000';
process.env.BASE_URL = 'http://localhost:4321';
process.env.SESSION_SECRET = 'rahasia-tes';

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const { pool, query } = require('../src/db');
const { migrate } = require('../scripts/migrate');
const { createApp } = require('../src/server');
const alur = require('../src/services/alur');
const { formatNomor, tanggalJakarta } = require('../src/numbering');

class Client {
  constructor(base) { this.base = base; this.cookies = {}; this.csrf = null; }

  async req(path, { method = 'GET', form, follow = true } = {}) {
    const headers = { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ') };
    let body;
    if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries({ _csrf: this.csrf, ...form })) {
        if (Array.isArray(v)) v.forEach((x) => params.append(k, x)); else if (v !== undefined) params.append(k, v);
      }
      body = params.toString();
    }
    const res = await fetch(this.base + path, { method, headers, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      this.cookies[pair.slice(0, i)] = pair.slice(i + 1);
    }
    const type = res.headers.get('content-type') || '';
    const out = { status: res.status, headers: res.headers, location: res.headers.get('location') };
    if (type.includes('pdf')) out.buffer = Buffer.from(await res.arrayBuffer());
    else {
      out.text = await res.text();
      const m = out.text.match(/name="_csrf" value="([a-f0-9]+)"/);
      if (m) this.csrf = m[1];
    }
    if (follow && res.status >= 300 && res.status < 400 && out.location) return this.req(out.location);
    return out;
  }

  get(path, opts) { return this.req(path, opts); }
  post(path, form, opts = {}) { return this.req(path, { method: 'POST', form, ...opts }); }

  async login(username, password) {
    await this.get('/login');
    const r = await this.post('/login', { username, password });
    assert.equal(r.status, 200, `login ${username} gagal`);
    assert.match(r.text, /Dashboard/);
  }
}

const PASS = 'Sandi-Tes-123';
let server; let base;
const clients = {};

const data = (n) => ({
  nama_pengaju: `Dr. Dosen ${n}`, nidn: `00112233${String(10 + n)}`,
  prodi: 'Teknik Informatika', judul_jurnal: `Penerapan Metode ${n} pada Sistem Informasi`, topik_penelitian: `Topik ${n}`,
});
const ambilToken = (html) => html.match(/INS-[A-Z0-9]{4}-[A-Z0-9]{4}/)[0];
const byToken = async (t) => (await query('SELECT * FROM pengajuan WHERE token=$1', [t])).rows[0];

test.before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  const hash = await bcrypt.hash(PASS, 4);
  for (const [username, role, nama, nip] of [
    ['staf', 'staf', 'Siti Staf', null],
    ['lppm', 'kepala_lppm', 'Prof. Dr. Kepala LPPM, M.Si.', '197001012000011001'],
    ['pusat', 'kepala_pusat', 'Dr. Kepala Pusat, M.T.', '198001012005011002'],
    ['admin', 'admin', 'Admin', null],
  ]) {
    await query(`INSERT INTO users (username,password_hash,nama,nip,jabatan,role) VALUES ($1,$2,$3,$4,$5,$6)`,
      [username, hash, nama, nip, role, role]);
  }
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const u of ['staf', 'lppm', 'pusat', 'admin']) {
    clients[u] = new Client(base);
    await clients[u].login(u, PASS);
  }
});

test.after(async () => {
  server.close();
  await pool.end();
});

test('alur lengkap: input -> nota dinas -> pemeriksaan -> surat -> paraf -> TTD -> pencairan', async () => {
  const { staf, lppm, pusat } = clients;
  const { tahun, bulan } = tanggalJakarta();

  // 1. Staf input 3 pengajuan, masing-masing mendapat token
  const tokens = [];
  for (const n of [1, 2, 3]) {
    const r = await staf.post('/pengajuan', data(n));
    assert.equal(r.status, 200);
    assert.match(r.text, /Tanda Terima/);
    tokens.push(ambilToken(r.text));
  }
  assert.equal(new Set(tokens).size, 3, 'token harus unik');
  const [A, B, C] = await Promise.all(tokens.map(byToken));
  assert.equal(A.status, 'diterima_staf');

  // 2. Pengaju cek progres tanpa login; NIDN disensor
  const publik = new Client(base);
  await publik.get('/cek');
  let r = await publik.post('/cek', { token: tokens[0].toLowerCase().replace(/-/g, ' ') });
  assert.equal(r.status, 200);
  assert.match(r.text, /Dr\. Dosen 1/);
  assert.match(r.text, /Berkas diterima LPPM/);
  assert.doesNotMatch(r.text, new RegExp(A.nidn), 'NIDN tidak boleh tampil utuh');
  r = await publik.post('/cek', { token: 'INS-ZZZZ-ZZZZ' });
  assert.equal(r.status, 404);

  // 3. Kepala LPPM melihat daftar, membuat 1 nota dinas untuk A dan B
  r = await lppm.get('/dashboard');
  assert.match(r.text, /Dr\. Dosen 1/);
  assert.match(r.text, /Dr\. Dosen 3/);
  r = await lppm.post('/lppm/nota', { ids: [A.id, B.id] });
  assert.equal(r.status, 200);
  assert.match(r.text, new RegExp(`${formatNomor(1, bulan, tahun).replace(/\//g, '\\/')}`), 'nomor nota 001/LPPM/UIKA/<bulan>/<tahun>');
  const nota = (await query('SELECT * FROM nota_dinas')).rows[0];
  assert.equal(nota.nomor, formatNomor(1, bulan, tahun));
  assert.match(nota.nomor, /^001\/LPPM\/UIKA\/[IVX]+\/\d{4}$/);
  assert.equal((await byToken(tokens[0])).status, 'nota_dinas');

  // 4. Kepala Pusat dapat mengunduh nota dinas dalam PDF
  const pdfNota = await pusat.get(`/nota/${nota.id}/pdf?unduh=1`);
  assert.equal(pdfNota.status, 200);
  assert.match(pdfNota.headers.get('content-disposition'), /^attachment; filename="Nota-Dinas-001-LPPM-UIKA-/);
  assert.equal(pdfNota.buffer.subarray(0, 5).toString(), '%PDF-');

  // 5. Pemeriksaan: pending tanpa alasan ditolak sistem; dengan alasan diterima
  r = await pusat.post(`/pusat/periksa/${B.id}`, { keputusan: 'pending', komentar: '', kembali: '/dashboard' });
  assert.match(r.text, /Alasan wajib diisi/);
  assert.equal((await byToken(tokens[1])).status, 'nota_dinas');
  await pusat.post(`/pusat/periksa/${A.id}`, { keputusan: 'diterima', komentar: '', kembali: '/dashboard' });
  await pusat.post(`/pusat/periksa/${B.id}`, { keputusan: 'pending', komentar: 'Bukti publikasi belum dilampirkan', kembali: '/dashboard' });
  assert.equal((await byToken(tokens[0])).status, 'diterima_pusat');
  assert.equal((await byToken(tokens[1])).status, 'pending');

  // Alasan pending tampil ke pengaju
  r = await publik.post('/cek', { token: tokens[1] });
  assert.match(r.text, /Bukti publikasi belum dilampirkan/);
  assert.match(r.text, /perlu dilengkapi/);

  // 6. Staf melengkapi B -> diperiksa ulang -> diterima. C: nota terpisah lalu ditolak (final)
  await staf.post(`/staf/lengkapi/${B.id}`, { catatan: 'Bukti terbit sudah dilampirkan' });
  assert.equal((await byToken(tokens[1])).status, 'nota_dinas');
  await pusat.post(`/pusat/periksa/${B.id}`, { keputusan: 'diterima', komentar: '', kembali: '/dashboard' });

  await lppm.post('/lppm/nota', { ids: [C.id] });
  await pusat.post(`/pusat/periksa/${C.id}`, { keputusan: 'ditolak', komentar: 'Jurnal tidak terindeks', kembali: '/dashboard' });
  assert.equal((await byToken(tokens[2])).status, 'ditolak');
  r = await staf.post(`/staf/lengkapi/${C.id}`, { catatan: 'coba lagi' });
  assert.match(r.text, /sudah diproses|statusnya berubah/, 'berkas ditolak tidak bisa dilanjutkan');
  assert.equal((await byToken(tokens[2])).status, 'ditolak');

  // 7. Staf membuat surat permohonan satu klik untuk A dan B (nomor berlanjut dari urutan bersama)
  r = await staf.post('/staf/surat', { ids: [A.id, B.id], kembali: '/dashboard' });
  assert.match(r.text, /2 surat permohonan pencairan dibuat/);
  const surat = (await query('SELECT s.*, p.token FROM surat_permohonan s JOIN pengajuan p ON p.id=s.pengajuan_id ORDER BY s.id')).rows;
  assert.deepEqual(surat.map((s) => s.nomor_urut), [3, 4], 'urutan 001-002 sudah dipakai nota dinas');
  assert.equal(surat[0].nomor, formatNomor(3, bulan, tahun));

  // Klik ganda tidak membuat surat kedua
  r = await staf.post('/staf/surat', { ids: [A.id], kembali: '/dashboard' });
  assert.match(r.text, /sudah diproses|statusnya berubah/);
  assert.equal((await query('SELECT COUNT(*)::int n FROM surat_permohonan')).rows[0].n, 2);

  // 8. Pratinjau draf sebelum paraf/TTD: PDF jadi dan verifikasi menyatakan BELUM LENGKAP
  const draf = await staf.get(`/surat/${surat[0].id}/pdf`);
  assert.equal(draf.buffer.subarray(0, 5).toString(), '%PDF-');
  r = await new Client(base).get(`/verifikasi/${surat[0].kode_verifikasi}`);
  assert.equal(r.status, 200);
  assert.match(r.text, /BELUM LENGKAP/);

  // Kepala LPPM tidak boleh menandatangani sebelum diparaf Kepala Pusat
  r = await lppm.post('/lppm/ttd', { ids: [A.id], kembali: '/dashboard' });
  assert.match(r.text, /sudah diproses|statusnya berubah/);

  // 9. Kepala Pusat paraf, lalu Kepala LPPM tanda tangan (satu klik)
  r = await pusat.post('/pusat/paraf', { ids: [A.id, B.id], kembali: '/dashboard' });
  assert.match(r.text, /2 surat diparaf/);
  assert.equal((await byToken(tokens[0])).status, 'surat_menunggu_ttd');
  r = await lppm.post('/lppm/ttd', { ids: [A.id, B.id], kembali: '/dashboard' });
  assert.match(r.text, /2 surat permohonan ditandatangani/);
  assert.equal((await byToken(tokens[0])).status, 'surat_diterima_kepala');

  // Surat final dapat dicetak; QR mengarah ke halaman verifikasi yang menyatakan SAH
  const final = await staf.get(`/surat/${surat[0].id}/pdf`);
  assert.equal(final.buffer.subarray(0, 5).toString(), '%PDF-');
  r = await new Client(base).get(`/verifikasi/${surat[0].kode_verifikasi}`);
  assert.match(r.text, /DOKUMEN SAH/);
  assert.match(r.text, /Prof\. Dr\. Kepala LPPM/);
  assert.match(r.text, /Dr\. Kepala Pusat/);
  r = await new Client(base).get('/verifikasi/000000000000000000000000');
  assert.equal(r.status, 404);

  // 10. Surat diajukan ke Rektor -> staf ubah status Surat Sudah Diajukan ke Rektor
  r = await staf.post('/staf/pencairan', { ids: [A.id, B.id], catatan: 'Diserahkan ke Sekretariat', kembali: '/dashboard' });
  assert.match(r.text, /2 pengajuan diubah statusnya menjadi Surat Sudah Diajukan ke Rektor/);
  r = await publik.post('/cek', { token: tokens[0] });
  assert.match(r.text, /Surat permohonan pencairan sudah diajukan ke Rektor/);

  // Riwayat lengkap tersimpan
  const rw = (await query('SELECT status FROM riwayat WHERE pengajuan_id=$1 ORDER BY id', [A.id])).rows.map((x) => x.status);
  assert.deepEqual(rw, ['diterima_staf', 'nota_dinas', 'diterima_pusat', 'surat_menunggu_paraf', 'surat_menunggu_ttd', 'surat_diterima_kepala', 'proses_pencairan']);
});

test('semua halaman dapat dirender untuk tiap peran', async () => {
  const p = (await query(`SELECT id FROM pengajuan ORDER BY id LIMIT 1`)).rows[0];
  const n = (await query(`SELECT id FROM nota_dinas ORDER BY id LIMIT 1`)).rows[0];
  const umum = ['/dashboard', '/pengajuan', '/pengajuan?status=pending&q=Dosen', `/pengajuan/${p.id}`, '/akun/password'];
  const nota = ['/nota', `/nota/${n.id}`];
  const cek = {
    staf: [...umum, '/pengajuan/baru', `/pengajuan/${p.id}/tanda-terima`],
    lppm: [...umum, ...nota],
    pusat: [...umum, ...nota],
    admin: [...umum, '/admin/users'],
  };
  for (const [peran, halaman] of Object.entries(cek)) {
    for (const h of halaman) {
      const r = await clients[peran].get(h);
      assert.equal(r.status, 200, `${peran} ${h} -> ${r.status}`);
    }
  }
  for (const h of ['/', '/cek', '/login']) assert.equal((await new Client(base).get(h)).status, 200, h);
  assert.equal((await clients.staf.get('/pengajuan/999999')).status, 404);
  assert.equal((await clients.staf.get('/pengajuan/abc')).status, 404);
});

test('hak akses dan CSRF', async () => {
  const { staf, lppm, pusat, admin } = clients;
  const anon = new Client(base);
  let r = await anon.get('/dashboard', { follow: false });
  assert.equal(r.status, 302);
  assert.equal(r.location, '/login');
  r = await anon.get('/nota/1/pdf', { follow: false });
  assert.equal(r.location, '/login');

  assert.equal((await staf.post('/lppm/nota', { ids: [1] })).status, 403);
  assert.equal((await staf.post('/pusat/paraf', { ids: [1] })).status, 403);
  assert.equal((await lppm.get('/pengajuan/baru')).status, 403);
  assert.equal((await pusat.post('/staf/surat', { ids: [1] })).status, 403);
  assert.equal((await staf.get('/admin/users')).status, 403);
  assert.equal((await admin.get('/admin/users')).status, 200);

  // POST tanpa token CSRF ditolak
  const saved = staf.csrf;
  staf.csrf = 'salah';
  r = await staf.post('/pengajuan', data(9));
  assert.equal(r.status, 403);
  staf.csrf = saved;

  // Validasi input
  r = await staf.post('/pengajuan', { ...data(9), nidn: 'abc' });
  assert.equal(r.status, 400);
  assert.match(r.text, /NIDN harus berupa angka/);

  // XSS di-escape
  r = await staf.post('/pengajuan', { ...data(8), nama_pengaju: '<script>alert(1)</script>' });
  assert.doesNotMatch(r.text, /<script>alert\(1\)<\/script>/);
});

test('admin: kelola pengguna, akun nonaktif tidak bisa login', async () => {
  const { admin } = clients;
  await admin.get('/admin/users');
  let r = await admin.post('/admin/users', { username: 'staf2', nama: 'Staf Dua', role: 'staf', password: 'sandi-panjang-1' });
  assert.match(r.text, /Akun staf2 dibuat/);
  const baru = new Client(base);
  await baru.login('staf2', 'sandi-panjang-1');
  const u = (await query(`SELECT id FROM users WHERE username='staf2'`)).rows[0];
  await admin.post(`/admin/users/${u.id}`, { nama: 'Staf Dua', role: 'staf' }); // aktif tidak dicentang -> nonaktif
  const lagi = new Client(base);
  await lagi.get('/login');
  r = await lagi.post('/login', { username: 'staf2', password: 'sandi-panjang-1' });
  assert.equal(r.status, 401);
  // Sesi lama pun langsung tidak berlaku
  r = await baru.get('/dashboard', { follow: false });
  assert.equal(r.location, '/login');
  // Admin tidak bisa menonaktifkan dirinya sendiri
  const me = (await query(`SELECT id FROM users WHERE username='admin'`)).rows[0];
  r = await admin.post(`/admin/users/${me.id}`, { nama: 'Admin', role: 'admin' });
  assert.match(r.text, /tidak dapat menonaktifkan/);
});

test('nomor surat tidak ganda saat dibuat bersamaan', async () => {
  const staf = (await query(`SELECT id, nama FROM users WHERE username='staf'`)).rows[0];
  const ids = [];
  for (let i = 0; i < 8; i++) {
    const { rows } = await query(
      `INSERT INTO pengajuan (token,nama_pengaju,judul_jurnal,nidn,topik_penelitian,prodi,status)
       VALUES ($1,'X','J','1234567890','T','P','diterima_pusat') RETURNING id`, [`INS-TEST-000${i}`]);
    ids.push(rows[0].id);
  }
  const awal = (await query(`SELECT terakhir FROM nomor_counter`)).rows[0].terakhir;
  await Promise.all(ids.map((id) => alur.buatSurat(staf, [id])));
  const nomor = (await query(`SELECT nomor_urut FROM surat_permohonan WHERE pengajuan_id = ANY($1) ORDER BY nomor_urut`, [ids])).rows.map((x) => x.nomor_urut);
  assert.equal(new Set(nomor).size, 8, 'tidak boleh ada nomor kembar');
  assert.deepEqual(nomor, Array.from({ length: 8 }, (_, i) => awal + 1 + i), 'nomor harus berurutan tanpa lompat');
});
