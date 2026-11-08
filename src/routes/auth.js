const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { requireLogin, flash } = require('../auth');

// Hash tiruan agar waktu respons sama untuk username yang tidak ada
const DUMMY_HASH = bcrypt.hashSync('tidak-dipakai', 10);
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));

module.exports = (limiter) => {
  const router = express.Router();

  router.get('/login', (req, res) => {
    if (req.user) return res.redirect('/dashboard');
    res.render('login', { galat: null, username: '' });
  });

  router.post('/login', limiter.login, async (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase().slice(0, 50);
    const password = String(req.body.password || '').slice(0, 200);
    const { rows } = await query(`SELECT id, password_hash FROM users WHERE username = $1 AND aktif = TRUE`, [username]);
    const ok = await bcrypt.compare(password, rows[0] ? rows[0].password_hash : DUMMY_HASH);
    if (!rows[0] || !ok) {
      return res.status(401).render('login', { galat: 'Username atau kata sandi salah.', username });
    }
    const returnTo = req.session.returnTo;
    await regenerate(req); // cegah session fixation
    req.session.userId = rows[0].id;
    res.redirect(returnTo && /^\/(?![/\\])/.test(returnTo) ? returnTo : '/dashboard');
  });

  router.post('/logout', (req, res) => {
    req.session.destroy(() => res.redirect('/'));
  });

  router.get('/akun/password', requireLogin, (req, res) => res.render('password', { galat: null }));

  router.post('/akun/password', requireLogin, async (req, res) => {
    const { lama, baru, ulang } = req.body;
    const { rows } = await query(`SELECT password_hash FROM users WHERE id = $1`, [req.user.id]);
    if (!(await bcrypt.compare(String(lama || ''), rows[0].password_hash))) {
      return res.status(400).render('password', { galat: 'Kata sandi lama salah.' });
    }
    if (String(baru || '').length < 8) return res.status(400).render('password', { galat: 'Kata sandi baru minimal 8 karakter.' });
    if (baru !== ulang) return res.status(400).render('password', { galat: 'Konfirmasi kata sandi tidak sama.' });
    await query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [req.user.id, await bcrypt.hash(baru, 10)]);
    flash(req, 'ok', 'Kata sandi berhasil diubah.');
    res.redirect('/dashboard');
  });

  return router;
};
