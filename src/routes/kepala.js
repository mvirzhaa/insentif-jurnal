// Tindakan Kepala LPPM (nota dinas, tanda tangan) dan Kepala Pusat (pemeriksaan, paraf)
const express = require('express');
const { requireLogin, requireRole, flash } = require('../auth');
const alur = require('../services/alur');

const router = express.Router();
const lppm = [requireLogin, requireRole('kepala_lppm')];
const pusat = [requireLogin, requireRole('kepala_pusat')];

const kembali = (req, fallback) => (/^\/(?![/\\])/.test(String(req.body.kembali || '')) ? req.body.kembali : fallback);
const toArray = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);

// Kepala LPPM: buat Nota Dinas untuk pengajuan terpilih (nomor otomatis, langsung ditandatangani elektronik)
router.post('/lppm/nota', ...lppm, async (req, res) => {
  const nota = await alur.buatNota(req.user, toArray(req.body.ids));
  flash(req, 'ok', `Nota Dinas ${nota.nomor} dibuat dan diteruskan ke Kepala Pusat.`);
  res.redirect(`/nota/${nota.id}`);
});

// Kepala LPPM: tanda tangan surat permohonan (satu klik, boleh banyak sekaligus)
router.post('/lppm/ttd', ...lppm, async (req, res) => {
  const n = await alur.tandatangani(req.user, toArray(req.body.ids));
  flash(req, 'ok', `${n} surat permohonan ditandatangani. Surat siap dicetak.`);
  res.redirect(kembali(req, '/dashboard'));
});

// Kepala Pusat: hasil pemeriksaan berkas (diterima / pending / ditolak + alasan)
router.post('/pusat/periksa/:id', ...pusat, async (req, res) => {
  await alur.periksa(req.user, req.params.id, req.body.keputusan, req.body.komentar);
  flash(req, 'ok', 'Hasil pemeriksaan disimpan dan diteruskan ke staf LPPM.');
  res.redirect(kembali(req, '/dashboard'));
});

// Kepala Pusat: paraf surat permohonan (satu klik, boleh banyak sekaligus)
router.post('/pusat/paraf', ...pusat, async (req, res) => {
  const n = await alur.paraf(req.user, toArray(req.body.ids));
  flash(req, 'ok', `${n} surat diparaf dan diteruskan ke Kepala LPPM.`);
  res.redirect(kembali(req, '/dashboard'));
});

module.exports = router;
