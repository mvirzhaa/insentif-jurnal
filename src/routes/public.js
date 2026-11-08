const express = require('express');
const { query } = require('../db');
const P = require('../services/pengajuan');

module.exports = (limiter) => {
  const router = express.Router();

  router.get('/', (req, res) => {
    if (req.user) return res.redirect('/dashboard');
    res.render('beranda');
  });

  router.get('/cek', (req, res) => res.render('cek', { hasil: null, galat: null, token: '' }));

  // Pengaju memasukkan token untuk melihat progres (tanpa login)
  router.post('/cek', limiter.cek, async (req, res) => {
    const input = String(req.body.token || '').slice(0, 40);
    const token = P.normalizeToken(input);
    const p = token ? await P.getByToken(token) : null;
    if (!p) {
      return res.status(404).render('cek', { hasil: null, token: input, galat: 'Token tidak ditemukan. Periksa kembali token pada tanda terima Anda.' });
    }
    const riwayat = (await P.riwayat(p.id)).map((r) => ({
      status: r.status,
      created_at: r.created_at,
      // Alasan hanya ditampilkan untuk hasil pemeriksaan pending/ditolak
      keterangan: ['pending', 'ditolak'].includes(r.status) ? r.keterangan : null,
    }));
    res.render('cek', { hasil: { p, riwayat }, token, galat: null });
  });

  // Halaman verifikasi keaslian dokumen (tujuan QR di PDF), publik
  router.get('/verifikasi/:kode', async (req, res) => {
    const kode = String(req.params.kode || '');
    let jenis = null; let data = null;
    if (/^[a-f0-9]{24}$/.test(kode)) {
      const nota = (await query(
        `SELECT n.*, (SELECT COUNT(*)::int FROM pengajuan p WHERE p.nota_id = n.id) AS jumlah
         FROM nota_dinas n WHERE n.kode_verifikasi = $1`, [kode])).rows[0];
      if (nota) { jenis = 'nota'; data = nota; }
      else {
        const surat = (await query(
          `SELECT s.*, p.nama_pengaju, p.nidn, p.prodi, p.judul_jurnal, n.nomor AS nota_nomor
           FROM surat_permohonan s JOIN pengajuan p ON p.id = s.pengajuan_id
           LEFT JOIN nota_dinas n ON n.id = p.nota_id
           WHERE s.kode_verifikasi = $1`, [kode])).rows[0];
        if (surat) { jenis = 'surat'; data = surat; }
      }
    }
    res.status(data ? 200 : 404).render('verifikasi', { jenis, data });
  });

  return router;
};
