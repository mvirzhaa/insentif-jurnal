// Tindakan staf LPPM: input pengajuan, edit, buat surat permohonan, lengkapi berkas pending, tandai proses pencairan
const express = require('express');
const { requireLogin, requireRole, flash } = require('../auth');
const P = require('../services/pengajuan');
const alur = require('../services/alur');

const router = express.Router();
const staf = [requireLogin, requireRole('staf')];

const kembali = (req, fallback) => (/^\/(?![/\\])/.test(String(req.body.kembali || '')) ? req.body.kembali : fallback);
const toArray = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const idParam = (req) => { const n = Number(req.params.id); return Number.isInteger(n) && n > 0 ? n : null; };

router.get('/pengajuan/baru', ...staf, (req, res) => {
  res.render('staf/form', { judul: 'Input Pengajuan Baru', aksi: '/pengajuan', v: {}, errors: [], edit: false });
});

router.post('/pengajuan', ...staf, async (req, res) => {
  const { values, errors } = P.validate(req.body);
  if (errors.length) {
    return res.status(400).render('staf/form', { judul: 'Input Pengajuan Baru', aksi: '/pengajuan', v: values, errors, edit: false });
  }
  const p = await P.create(req.user, values);
  res.redirect(`/pengajuan/${p.id}/tanda-terima`);
});

// Tanda terima berisi token untuk pengaju (bisa dicetak)
router.get('/pengajuan/:id/tanda-terima', ...staf, async (req, res) => {
  const p = idParam(req) && await P.get(idParam(req));
  if (!p) return res.status(404).render('error', { judul: 'Tidak ditemukan', pesan: 'Data tidak ada.' });
  res.render('staf/tanda-terima', { p });
});

router.get('/pengajuan/:id/edit', ...staf, async (req, res) => {
  const p = idParam(req) && await P.get(idParam(req));
  if (!p) return res.status(404).render('error', { judul: 'Tidak ditemukan', pesan: 'Data tidak ada.' });
  if (p.status !== 'diterima_staf') {
    flash(req, 'error', 'Data hanya bisa diubah sebelum nota dinas dibuat.');
    return res.redirect(`/pengajuan/${p.id}`);
  }
  res.render('staf/form', { judul: 'Ubah Data Pengajuan', aksi: `/pengajuan/${p.id}/edit`, v: p, errors: [], edit: true, id: p.id });
});

router.post('/pengajuan/:id/edit', ...staf, async (req, res) => {
  const id = idParam(req);
  const { values, errors } = P.validate(req.body);
  if (errors.length) {
    return res.status(400).render('staf/form', { judul: 'Ubah Data Pengajuan', aksi: `/pengajuan/${id}/edit`, v: values, errors, edit: true, id });
  }
  const ok = await P.update(id, values);
  flash(req, ok ? 'ok' : 'error', ok ? 'Data pengajuan diperbarui.' : 'Data tidak bisa diubah karena nota dinas sudah dibuat.');
  res.redirect(`/pengajuan/${id}`);
});

// Satu klik: buat surat permohonan pencairan (satu atau banyak pengajuan yang sudah diterima Kepala Pusat)
router.post('/staf/surat', ...staf, async (req, res) => {
  const surat = await alur.buatSurat(req.user, toArray(req.body.ids));
  flash(req, 'ok', `${surat.length} surat permohonan pencairan dibuat (${surat.map((s) => s.nomor).join(', ')}). Menunggu paraf Kepala Pusat.`);
  res.redirect(kembali(req, '/dashboard'));
});

router.post('/staf/lengkapi/:id', ...staf, async (req, res) => {
  await alur.lengkapi(req.user, idParam(req), req.body.catatan);
  flash(req, 'ok', 'Berkas dikembalikan ke Kepala Pusat untuk diperiksa ulang.');
  res.redirect(kembali(req, `/pengajuan/${idParam(req)}`));
});

router.post('/staf/pencairan', ...staf, async (req, res) => {
  const n = await alur.prosesPencairan(req.user, toArray(req.body.ids), req.body.catatan);
  flash(req, 'ok', `${n} pengajuan diubah statusnya menjadi Surat Sudah Diajukan ke Rektor.`);
  res.redirect(kembali(req, '/dashboard'));
});

module.exports = router;
