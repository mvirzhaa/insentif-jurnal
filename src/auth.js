const crypto = require('crypto');
const { query } = require('./db');

const ROLE_LABEL = {
  admin: 'Administrator',
  staf: 'Staf LPPM',
  kepala_lppm: 'Kepala LPPM',
  kepala_pusat: 'Kepala Pusat Jurnal & HKI',
};

// Muat pengguna dari sesi pada setiap permintaan; akun nonaktif langsung dikeluarkan
async function loadUser(req, res, next) {
  if (req.session && req.session.userId) {
    const { rows } = await query(
      `SELECT id, username, nama, nip, jabatan, role FROM users WHERE id = $1 AND aktif = TRUE`,
      [req.session.userId]
    );
    if (rows[0]) req.user = rows[0];
    else delete req.session.userId;
  }
  res.locals.user = req.user || null;
  res.locals.roleLabel = ROLE_LABEL;
  next();
}

function requireLogin(req, res, next) {
  if (req.user) return next();
  if (req.method === 'GET') req.session.returnTo = req.originalUrl;
  res.redirect('/login');
}

const requireRole = (...roles) => (req, res, next) => {
  if (req.user && roles.includes(req.user.role)) return next();
  res.status(403).render('error', { judul: 'Akses ditolak', pesan: 'Anda tidak memiliki hak untuk halaman atau tindakan ini.' });
};

// Perlindungan CSRF: token acak per sesi, wajib ada di setiap POST
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrfToken = req.session.csrf;
  if (req.method === 'POST') {
    const sent = Buffer.from(String((req.body && req.body._csrf) || ''));
    const real = Buffer.from(req.session.csrf);
    if (sent.length !== real.length || !crypto.timingSafeEqual(sent, real)) {
      return res.status(403).render('error', { judul: 'Permintaan ditolak', pesan: 'Sesi formulir tidak valid atau kedaluwarsa. Muat ulang halaman lalu coba lagi.' });
    }
  }
  next();
}

function flash(req, type, text) {
  req.session.flash = { type, text };
}

module.exports = { loadUser, requireLogin, requireRole, csrf, flash, ROLE_LABEL };
