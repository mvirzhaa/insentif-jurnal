// Halaman bersama untuk semua pengguna internal: dashboard, daftar, detail, nota, dan unduhan PDF
const express = require('express');
const { query } = require('../db');
const { requireLogin } = require('../auth');
const P = require('../services/pengajuan');
const pdf = require('../pdf');
const { STATUS } = require('../status');

const router = express.Router();

const idParam = (req) => {
  const n = Number(req.params.id);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const notFound = (res) => res.status(404).render('error', { judul: 'Tidak ditemukan', pesan: 'Data yang Anda cari tidak ada.' });

const daftarNota = async (limit = 30) => (await query(
  `SELECT n.*, COUNT(p.id)::int AS jumlah,
          COUNT(*) FILTER (WHERE p.status = 'nota_dinas')::int AS belum_diperiksa
   FROM nota_dinas n LEFT JOIN pengajuan p ON p.nota_id = n.id
   GROUP BY n.id ORDER BY n.id DESC LIMIT $1`, [limit])).rows;

router.get('/dashboard', requireLogin, async (req, res) => {
  const counts = await P.hitungPerStatus();
  const role = req.user.role;
  if (role === 'staf') {
    const [pending, diterimaPusat, suratSiap, terbaru] = await Promise.all([
      P.list({ status: 'pending' }), P.list({ status: 'diterima_pusat' }),
      P.list({ status: 'surat_diterima_kepala' }), P.list({ limit: 8 }),
    ]);
    return res.render('dashboard-staf', { counts, pending, diterimaPusat, suratSiap, terbaru });
  }
  if (role === 'kepala_lppm') {
    const [menungguNota, menungguTtd, nota] = await Promise.all([
      P.list({ status: 'diterima_staf' }), P.list({ status: 'surat_menunggu_ttd' }), daftarNota(10),
    ]);
    return res.render('dashboard-lppm', { counts, menungguNota, menungguTtd, nota });
  }
  if (role === 'kepala_pusat') {
    const [menungguPeriksa, menungguParaf, nota] = await Promise.all([
      P.list({ status: 'nota_dinas' }), P.list({ status: 'surat_menunggu_paraf' }), daftarNota(10),
    ]);
    return res.render('dashboard-pusat', { counts, menungguPeriksa, menungguParaf, nota });
  }
  res.render('dashboard-admin', { counts });
});

// Daftar lengkap dengan filter dan pencarian
router.get('/pengajuan', requireLogin, async (req, res) => {
  const status = STATUS[req.query.status] ? req.query.status : '';
  const q = String(req.query.q || '').trim().slice(0, 100);
  const rows = await P.list({ status: status || undefined, q: q || undefined });
  res.render('daftar', { rows, status, q });
});

// 'baru' harus didefinisikan sebelum ':id' (lihat routes/staf.js yang dimuat setelah file ini)
router.get('/pengajuan/:id', requireLogin, async (req, res, next) => {
  const id = idParam(req);
  if (!id) return next(); // mis. /pengajuan/baru -> diteruskan ke router staf
  const p = await P.get(id);
  if (!p) return notFound(res);
  res.render('pengajuan', { p, riwayat: await P.riwayat(id) });
});

router.get('/nota', requireLogin, async (req, res) => {
  res.render('nota-daftar', { nota: await daftarNota(200) });
});

router.get('/nota/:id', requireLogin, async (req, res) => {
  const id = idParam(req);
  if (!id) return notFound(res);
  const nota = (await query(`SELECT * FROM nota_dinas WHERE id = $1`, [id])).rows[0];
  if (!nota) return notFound(res);
  const items = (await query(`SELECT * FROM pengajuan WHERE nota_id = $1 ORDER BY id`, [id])).rows;
  res.render('nota', { nota, items });
});

const namaFile = (prefix, nomor) => `${prefix}-${String(nomor).replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;

function kirimPdf(req, res, doc, filename) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${req.query.unduh ? 'attachment' : 'inline'}; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  doc.pipe(res);
  doc.end();
}

router.get('/nota/:id/pdf', requireLogin, async (req, res) => {
  const id = idParam(req);
  const nota = id && (await query(`SELECT * FROM nota_dinas WHERE id = $1`, [id])).rows[0];
  if (!nota) return notFound(res);
  const items = (await query(`SELECT * FROM pengajuan WHERE nota_id = $1 ORDER BY id`, [id])).rows;
  kirimPdf(req, res, await pdf.notaDinas(nota, items), namaFile('Nota-Dinas', nota.nomor));
});

router.get('/surat/:id/pdf', requireLogin, async (req, res) => {
  const id = idParam(req);
  const s = id && (await query(`SELECT * FROM surat_permohonan WHERE id = $1`, [id])).rows[0];
  if (!s) return notFound(res);
  const p = await P.get(s.pengajuan_id);
  kirimPdf(req, res, await pdf.suratPermohonan(s, p), namaFile('Surat-Permohonan-Pencairan', s.nomor));
});

module.exports = router;
