// Muat .env bila ada (Node >= 20.12)
try { process.loadEnvFile(); } catch { /* tidak ada .env: pakai environment */ }

const env = process.env;
const bool = (v, d = false) => (v === undefined ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

const baseUrl = (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, '');
let derivedBasePath = '';
try {
  const p = new URL(baseUrl).pathname;
  derivedBasePath = p === '/' ? '' : p.replace(/\/+$/, '');
} catch {
  derivedBasePath = '';
}
const basePath = env.BASE_PATH !== undefined ? env.BASE_PATH.replace(/\/+$/, '') : derivedBasePath;

const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 3000),
  databaseUrl: env.DATABASE_URL || 'postgres://insentif:insentif_dev@localhost:5432/insentif_jurnal',
  sessionSecret: env.SESSION_SECRET || 'ganti-rahasia-ini-di-produksi',
  // URL publik aplikasi; dipakai untuk isi QR verifikasi di PDF
  baseUrl,
  // Subpath URL aplikasi (mis. /insentif-jurnal atau kosong bila di root)
  basePath,
  trustProxy: env.TRUST_PROXY ? (isNaN(Number(env.TRUST_PROXY)) ? env.TRUST_PROXY : Number(env.TRUST_PROXY)) : false,
  cookieSecure: bool(env.COOKIE_SECURE, false),
  autoMigrate: bool(env.AUTO_MIGRATE, true),

  // Identitas surat
  institusiNama: env.INSTITUSI_NAMA || 'Universitas Ibn Khaldun Bogor',
  institusiKode: env.INSTITUSI_KODE || 'UIKA',
  unitNama: env.UNIT_NAMA || 'Lembaga Penelitian dan Pengabdian kepada Masyarakat (LPPM)',
  unitKode: env.UNIT_KODE || 'LPPM',
  alamat: env.ALAMAT_KOP || 'Jl. K.H. Sholeh Iskandar Km. 2, Kedung Badak, Tanah Sareal, Kota Bogor 16162',
  kota: env.KOTA_SURAT || 'Bogor',
  pusatNama: env.PUSAT_NAMA || 'Pusat Pengelolaan Jurnal dan HKI',

  limitLogin: Number(env.RATE_LIMIT_LOGIN || 10),
  limitCek: Number(env.RATE_LIMIT_CEK || 30),
};

module.exports = config;
