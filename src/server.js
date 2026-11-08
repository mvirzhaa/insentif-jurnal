const path = require('path');
const express = require('express');
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const config = require('./config');
const { pool } = require('./db');
const { loadUser, csrf } = require('./auth');
const { AlurError } = require('./services/alur');
const fmt = require('./format');
const { info, STATUS, TAHAP_PUBLIK } = require('./status');

function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } },
    hsts: config.cookieSecure,
  }));
  if (config.basePath) {
    app.use(config.basePath, express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
  }
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  app.use(session({
    name: 'insentif.sid',
    store: new PgStore({ pool, createTableIfMissing: true }),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      maxAge: 8 * 60 * 60 * 1000,
      path: config.basePath || '/',
    },
  }));

  // Pembungkus res.redirect agar otomatis menyesuaikan basePath (mis. /insentif-jurnal)
  app.use((req, res, next) => {
    const origRedirect = res.redirect.bind(res);
    res.redirect = function (urlOrStatus, url) {
      let target = typeof urlOrStatus === 'string' ? urlOrStatus : url;
      const status = typeof urlOrStatus === 'number' ? urlOrStatus : 302;
      if (config.basePath && typeof target === 'string') {
        if (target.startsWith('/') && !target.startsWith(config.basePath + '/') && target !== config.basePath) {
          target = config.basePath + (target === '/' ? '/' : target);
        }
      }
      return origRedirect(status, target);
    };
    next();
  });

  // Variabel yang tersedia di semua tampilan
  app.use((req, res, next) => {
    res.locals.fmt = fmt;
    res.locals.statusInfo = info;
    res.locals.STATUS = STATUS;
    res.locals.TAHAP_PUBLIK = TAHAP_PUBLIK;
    res.locals.cfg = config;
    res.locals.flash = req.session.flash || null;
    delete req.session.flash;
    res.locals.basePath = config.basePath;
    const relPath = config.basePath && req.path.startsWith(config.basePath)
      ? req.path.slice(config.basePath.length) || '/'
      : req.path;
    res.locals.path = relPath;
    res.locals.url = (p = '') => {
      if (!p || p === '/') return config.basePath ? config.basePath + '/' : '/';
      if (p.startsWith('http://') || p.startsWith('https://')) return p;
      const clean = p.startsWith('/') ? p : '/' + p;
      return `${config.basePath}${clean}`;
    };
    next();
  });
  app.use(loadUser);
  app.use(csrf);

  const batas = (limit, judul) => rateLimit({
    windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false,
    handler: (req, res) => res.status(429).render('error', { judul, pesan: 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.' }),
  });
  const limiter = { login: batas(config.limitLogin, 'Terlalu banyak percobaan login'), cek: batas(config.limitCek, 'Terlalu banyak pengecekan') };

  const router = express.Router();
  router.use(require('./routes/public')(limiter));
  router.use(require('./routes/auth')(limiter));
  router.use(require('./routes/internal'));
  router.use(require('./routes/staf'));
  router.use(require('./routes/kepala'));
  router.use(require('./routes/admin'));

  if (config.basePath) {
    app.use((req, res, next) => {
      if (req.path === config.basePath) {
        return res.redirect(301, config.basePath + '/');
      }
      next();
    });
    app.use(config.basePath, router);
  }
  app.use('/', router);

  app.use((req, res) => res.status(404).render('error', { judul: 'Halaman tidak ditemukan', pesan: 'Alamat yang Anda buka tidak ada.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof AlurError) {
      req.session.flash = { type: 'error', text: err.message };
      const back = req.body && /^\/(?![/\\])/.test(String(req.body.kembali || '')) ? req.body.kembali : '/dashboard';
      return res.redirect(back);
    }
    console.error(err);
    res.status(500).render('error', { judul: 'Terjadi kesalahan', pesan: 'Terjadi kesalahan di server. Silakan coba lagi.' });
  });

  return app;
}

async function main() {
  if (config.autoMigrate) await require('../scripts/migrate').migrate();
  if (config.env === 'production' && config.sessionSecret.startsWith('ganti-')) {
    console.error('PERINGATAN: SESSION_SECRET masih bawaan. Ganti di .env sebelum produksi.');
  }
  createApp().listen(config.port, () => console.log(`Aplikasi Insentif Jurnal berjalan di ${config.baseUrl} (port ${config.port})`));
}

module.exports = { createApp };

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
