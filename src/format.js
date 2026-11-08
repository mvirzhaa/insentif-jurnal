const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// '2026-11-08' -> '8 November 2026'
function tanggalPanjang(iso) {
  if (!iso) return '-';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}

// Date/ISO timestamp -> '8 November 2026, 22:00 WIB'
function waktuWib(value) {
  if (!value) return '-';
  const d = new Date(value);
  const tgl = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const jam = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${tanggalPanjang(tgl)}, ${jam} WIB`;
}

// Sensor NIDN di halaman publik: 12******90
function maskNidn(nidn) {
  const s = String(nidn || '');
  if (s.length <= 4) return '****';
  return s.slice(0, 2) + '*'.repeat(s.length - 4) + s.slice(-2);
}

module.exports = { tanggalPanjang, waktuWib, maskNidn, BULAN };
