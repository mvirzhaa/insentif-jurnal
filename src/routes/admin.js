// Administrator: kelola akun pengguna. Nama/NIP/jabatan pejabat dicetak di PDF surat.
const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { requireLogin, requireRole, flash } = require('../auth');

const router = express.Router();
const admin = [requireLogin, requireRole('admin')];
const ROLES = ['staf', 'kepala_lppm', 'kepala_pusat', 'admin'];
const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const idParam = (req) => { const n = Number(req.params.id); return Number.isInteger(n) && n > 0 ? n : null; };

const tampil = async (res, extra = {}) => {
  const { rows } = await query(`SELECT id, username, nama, nip, jabatan, role, aktif FROM users ORDER BY aktif DESC, role, nama`);
  res.render('admin/users', { users: rows, ROLES, galat: null, v: {}, ...extra });
};

router.get('/admin/users', ...admin, (req, res) => tampil(res));

router.post('/admin/users', ...admin, async (req, res) => {
  const v = {
    username: clean(req.body.username, 50).toLowerCase(), nama: clean(req.body.nama, 150),
    nip: clean(req.body.nip, 50), jabatan: clean(req.body.jabatan, 150), role: req.body.role,
  };
  const password = String(req.body.password || '');
  let galat = null;
  if (!/^[a-z0-9._-]{3,50}$/.test(v.username)) galat = 'Username 3-50 karakter: huruf kecil, angka, titik, garis bawah atau strip.';
  else if (!v.nama) galat = 'Nama wajib diisi.';
  else if (!ROLES.includes(v.role)) galat = 'Peran tidak valid.';
  else if (password.length < 8) galat = 'Kata sandi minimal 8 karakter.';
  if (galat) return tampil(res.status(400), { galat, v });
  try {
    await query(
      `INSERT INTO users (username, password_hash, nama, nip, jabatan, role) VALUES ($1,$2,$3,$4,$5,$6)`,
      [v.username, await bcrypt.hash(password, 10), v.nama, v.nip || null, v.jabatan || null, v.role]
    );
  } catch (e) {
    if (e.code === '23505') return tampil(res.status(400), { galat: 'Username sudah dipakai.', v });
    throw e;
  }
  flash(req, 'ok', `Akun ${v.username} dibuat.`);
  res.redirect('/admin/users');
});

router.post('/admin/users/:id', ...admin, async (req, res) => {
  const id = idParam(req);
  const role = req.body.role;
  const aktif = req.body.aktif === '1';
  if (!ROLES.includes(role) || !clean(req.body.nama, 150)) {
    flash(req, 'error', 'Nama wajib diisi dan peran harus valid.');
    return res.redirect('/admin/users');
  }
  if (id === req.user.id && (!aktif || role !== 'admin')) {
    flash(req, 'error', 'Anda tidak dapat menonaktifkan atau menurunkan peran akun Anda sendiri.');
    return res.redirect('/admin/users');
  }
  await query(
    `UPDATE users SET nama=$2, nip=$3, jabatan=$4, role=$5, aktif=$6 WHERE id=$1`,
    [id, clean(req.body.nama, 150), clean(req.body.nip, 50) || null, clean(req.body.jabatan, 150) || null, role, aktif]
  );
  flash(req, 'ok', 'Data pengguna diperbarui.');
  res.redirect('/admin/users');
});

router.post('/admin/users/:id/password', ...admin, async (req, res) => {
  const password = String(req.body.password || '');
  if (password.length < 8) {
    flash(req, 'error', 'Kata sandi minimal 8 karakter.');
    return res.redirect('/admin/users');
  }
  await query(`UPDATE users SET password_hash=$2 WHERE id=$1`, [idParam(req), await bcrypt.hash(password, 10)]);
  flash(req, 'ok', 'Kata sandi diatur ulang.');
  res.redirect('/admin/users');
});

module.exports = router;
