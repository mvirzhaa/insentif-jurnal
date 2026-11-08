const config = require('./config');

const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

// Tanggal "hari ini" menurut Asia/Jakarta (WIB), bukan zona waktu server
function tanggalJakarta(now = new Date()) {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const [tahun, bulan, hari] = iso.split('-').map(Number);
  return { iso, tahun, bulan, hari };
}

function formatNomor(urut, bulan, tahun) {
  return `${String(urut).padStart(3, '0')}/${config.unitKode}/${config.institusiKode}/${ROMAWI[bulan - 1]}/${tahun}`;
}

// Ambil nomor surat berikutnya. HARUS dipanggil di dalam transaksi (client dari tx()):
// baris penghitung terkunci sampai commit, sehingga nomor tidak pernah ganda
// meskipun dua orang membuat surat bersamaan, dan tidak ada nomor yang terlompat bila transaksi gagal.
async function nextNomor(client, now = new Date()) {
  const { iso, tahun, bulan } = tanggalJakarta(now);
  const { rows } = await client.query(
    `INSERT INTO nomor_counter (tahun, terakhir) VALUES ($1, 1)
     ON CONFLICT (tahun) DO UPDATE SET terakhir = nomor_counter.terakhir + 1
     RETURNING terakhir`,
    [tahun]
  );
  const urut = rows[0].terakhir;
  return { urut, tahun, tanggal: iso, nomor: formatNomor(urut, bulan, tahun) };
}

module.exports = { nextNomor, formatNomor, tanggalJakarta, ROMAWI };
