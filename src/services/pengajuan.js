const crypto = require('crypto');
const { query, tx } = require('../db');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // tanpa 0/O/1/I agar mudah dibaca

function chunk(n) {
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}

// Token cek progres, mis. INS-K7M2-9QXA (32^8 kemungkinan)
const newToken = () => `INS-${chunk(4)}-${chunk(4)}`;

// Terima input bebas ("ins k7m2 9qxa", "INSK7M29QXA") -> format baku, atau null bila tidak valid
function normalizeToken(input) {
  const raw = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = raw.match(/^INS([A-Z0-9]{8})$/);
  return m ? `INS-${m[1].slice(0, 4)}-${m[1].slice(4)}` : null;
}

const clean = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);

function validate(body) {
  const values = {
    nama_pengaju: clean(body.nama_pengaju, 150),
    judul_jurnal: clean(body.judul_jurnal, 500),
    nidn: String(body.nidn || '').replace(/\s+/g, ''),
    topik_penelitian: clean(body.topik_penelitian, 500),
    prodi: clean(body.prodi, 150),
  };
  const errors = [];
  if (!values.nama_pengaju) errors.push('Nama pengaju wajib diisi.');
  if (!values.judul_jurnal) errors.push('Judul jurnal wajib diisi.');
  if (!/^\d{8,20}$/.test(values.nidn)) errors.push('NIDN harus berupa angka (biasanya 10 digit).');
  if (!values.topik_penelitian) errors.push('Topik penelitian wajib diisi.');
  if (!values.prodi) errors.push('Program studi wajib diisi.');
  return { values, errors };
}

async function addRiwayat(client, pengajuanId, status, keterangan, oleh) {
  await client.query(
    `INSERT INTO riwayat (pengajuan_id, status, keterangan, oleh_nama) VALUES ($1,$2,$3,$4)`,
    [pengajuanId, status, keterangan || null, oleh || null]
  );
}

async function create(user, values) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await tx(async (c) => {
        const { rows } = await c.query(
          `INSERT INTO pengajuan (token, nama_pengaju, judul_jurnal, nidn, topik_penelitian, prodi, dibuat_oleh)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [newToken(), values.nama_pengaju, values.judul_jurnal, values.nidn, values.topik_penelitian, values.prodi, user.id]
        );
        await addRiwayat(c, rows[0].id, 'diterima_staf', 'Berkas fisik diterima dan diinput staf LPPM.', user.nama);
        return rows[0];
      });
    } catch (e) {
      if (e.code === '23505' && String(e.constraint).includes('token')) continue; // token bentrok: ulangi
      throw e;
    }
  }
  throw new Error('Gagal membuat token unik.');
}

async function update(id, values) {
  const { rowCount } = await query(
    `UPDATE pengajuan SET nama_pengaju=$2, judul_jurnal=$3, nidn=$4, topik_penelitian=$5, prodi=$6, updated_at=now()
     WHERE id=$1 AND status='diterima_staf'`,
    [id, values.nama_pengaju, values.judul_jurnal, values.nidn, values.topik_penelitian, values.prodi]
  );
  return rowCount > 0;
}

const SELECT_LENGKAP = `
  SELECT p.*, n.nomor AS nota_nomor, n.tanggal AS nota_tanggal,
         s.id AS surat_id, s.nomor AS surat_nomor, s.tanggal AS surat_tanggal,
         s.paraf_nama, s.paraf_at, s.ttd_nama, s.ttd_at
  FROM pengajuan p
  LEFT JOIN nota_dinas n ON n.id = p.nota_id
  LEFT JOIN surat_permohonan s ON s.pengajuan_id = p.id`;

async function get(id) {
  const { rows } = await query(`${SELECT_LENGKAP} WHERE p.id = $1`, [id]);
  return rows[0] || null;
}

async function getByToken(token) {
  const { rows } = await query(`${SELECT_LENGKAP} WHERE p.token = $1`, [token]);
  return rows[0] || null;
}

const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');

async function list({ status, q, limit = 500 } = {}) {
  const params = [];
  const where = [];
  if (status) { params.push(status); where.push(`p.status = $${params.length}`); }
  if (q) {
    params.push(`%${escapeLike(q)}%`);
    const n = params.length;
    where.push(`(p.nama_pengaju ILIKE $${n} OR p.judul_jurnal ILIKE $${n} OR p.nidn ILIKE $${n}
                 OR p.token ILIKE $${n} OR p.prodi ILIKE $${n} OR p.topik_penelitian ILIKE $${n})`);
  }
  params.push(limit);
  const sql = `${SELECT_LENGKAP} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY p.id DESC LIMIT $${params.length}`;
  return (await query(sql, params)).rows;
}

async function riwayat(id) {
  return (await query(`SELECT * FROM riwayat WHERE pengajuan_id = $1 ORDER BY id`, [id])).rows;
}

async function hitungPerStatus() {
  const { rows } = await query(`SELECT status, COUNT(*)::int AS n FROM pengajuan GROUP BY status`);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

module.exports = {
  newToken, normalizeToken, validate, create, update, get, getByToken, list, riwayat, hitungPerStatus, addRiwayat,
};
