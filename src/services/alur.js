// Seluruh perubahan status pengajuan ada di sini. Setiap fungsi:
//  - berjalan dalam satu transaksi,
//  - mengunci baris dengan SELECT ... FOR UPDATE dan memeriksa status asal (anti klik ganda / dua pejabat bersamaan),
//  - mencatat riwayat.
const crypto = require('crypto');
const { tx } = require('../db');
const { nextNomor } = require('../numbering');
const { addRiwayat } = require('./pengajuan');

class AlurError extends Error {}

const kodeVerifikasi = () => crypto.randomBytes(12).toString('hex');

const uniqueIds = (ids) => [...new Set((ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);

async function kunci(client, ids, status) {
  if (!ids.length) throw new AlurError('Pilih minimal satu pengajuan.');
  const { rows } = await client.query(
    `SELECT * FROM pengajuan WHERE id = ANY($1::int[]) AND status = $2 ORDER BY id FOR UPDATE`,
    [ids, status]
  );
  if (rows.length !== ids.length) {
    throw new AlurError('Sebagian pengajuan sudah diproses orang lain atau statusnya berubah. Muat ulang halaman lalu coba lagi.');
  }
  return rows;
}

const snapshot = (u) => [u.nama, u.nip || null, u.jabatan || null];

// Kepala LPPM: buat satu Nota Dinas (bernomor otomatis) untuk satu atau beberapa pengajuan
async function buatNota(user, ids) {
  ids = uniqueIds(ids);
  return tx(async (c) => {
    const rows = await kunci(c, ids, 'diterima_staf');
    const no = await nextNomor(c);
    const { rows: [nota] } = await c.query(
      `INSERT INTO nota_dinas (nomor_urut, tahun, nomor, tanggal, kode_verifikasi, dibuat_oleh, ttd_nama, ttd_nip, ttd_jabatan)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [no.urut, no.tahun, no.nomor, no.tanggal, kodeVerifikasi(), user.id, ...snapshot(user)]
    );
    for (const p of rows) {
      await c.query(`UPDATE pengajuan SET status='nota_dinas', nota_id=$2, updated_at=now() WHERE id=$1`, [p.id, nota.id]);
      await addRiwayat(c, p.id, 'nota_dinas', `Nota Dinas ${nota.nomor} dibuat Kepala LPPM untuk diperiksa Kepala Pusat.`, user.nama);
    }
    return nota;
  });
}

const HASIL = {
  diterima: { status: 'diterima_pusat', teks: 'Berkas DITERIMA Kepala Pusat' },
  pending: { status: 'pending', teks: 'Berkas PENDING' },
  ditolak: { status: 'ditolak', teks: 'Berkas DITOLAK' },
};

// Kepala Pusat: hasil pemeriksaan berkas fisik
async function periksa(user, id, keputusan, komentar) {
  const hasil = HASIL[keputusan];
  if (!hasil) throw new AlurError('Keputusan tidak valid.');
  komentar = String(komentar || '').trim().slice(0, 1000);
  if (keputusan !== 'diterima' && !komentar) throw new AlurError('Alasan wajib diisi untuk status pending atau ditolak.');
  return tx(async (c) => {
    const [p] = await kunci(c, [Number(id)], 'nota_dinas');
    await c.query(`UPDATE pengajuan SET status=$2, komentar_pusat=$3, updated_at=now() WHERE id=$1`, [p.id, hasil.status, komentar || null]);
    await addRiwayat(c, p.id, hasil.status, komentar ? `${hasil.teks}: ${komentar}` : hasil.teks, user.nama);
  });
}

// Staf LPPM: berkas yang pending sudah dilengkapi -> kembali ke Kepala Pusat
async function lengkapi(user, id, catatan) {
  catatan = String(catatan || '').trim().slice(0, 1000);
  if (!catatan) throw new AlurError('Tuliskan apa yang sudah dilengkapi.');
  return tx(async (c) => {
    const [p] = await kunci(c, [Number(id)], 'pending');
    await c.query(`UPDATE pengajuan SET status='nota_dinas', komentar_pusat=NULL, updated_at=now() WHERE id=$1`, [p.id]);
    await addRiwayat(c, p.id, 'nota_dinas', `Berkas dilengkapi, diperiksa ulang: ${catatan}`, user.nama);
  });
}

// Staf LPPM: satu klik membuat Surat Permohonan Pencairan ke Rektor (bernomor otomatis)
async function buatSurat(user, ids) {
  ids = uniqueIds(ids);
  return tx(async (c) => {
    const rows = await kunci(c, ids, 'diterima_pusat');
    const hasil = [];
    for (const p of rows) {
      const no = await nextNomor(c);
      const { rows: [s] } = await c.query(
        `INSERT INTO surat_permohonan (pengajuan_id, nomor_urut, tahun, nomor, tanggal, kode_verifikasi, dibuat_oleh)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [p.id, no.urut, no.tahun, no.nomor, no.tanggal, kodeVerifikasi(), user.id]
      );
      await c.query(`UPDATE pengajuan SET status='surat_menunggu_paraf', updated_at=now() WHERE id=$1`, [p.id]);
      await addRiwayat(c, p.id, 'surat_menunggu_paraf', `Surat permohonan pencairan ${s.nomor} dibuat, menunggu paraf Kepala Pusat.`, user.nama);
      hasil.push(s);
    }
    return hasil;
  });
}

// Kepala Pusat: paraf elektronik (satu klik, bisa banyak sekaligus)
async function paraf(user, ids) {
  ids = uniqueIds(ids);
  return tx(async (c) => {
    const rows = await kunci(c, ids, 'surat_menunggu_paraf');
    for (const p of rows) {
      await c.query(
        `UPDATE surat_permohonan SET paraf_oleh=$2, paraf_nama=$3, paraf_nip=$4, paraf_jabatan=$5, paraf_at=now() WHERE pengajuan_id=$1`,
        [p.id, user.id, ...snapshot(user)]
      );
      await c.query(`UPDATE pengajuan SET status='surat_menunggu_ttd', updated_at=now() WHERE id=$1`, [p.id]);
      await addRiwayat(c, p.id, 'surat_menunggu_ttd', 'Surat permohonan diparaf Kepala Pusat, menunggu tanda tangan Kepala LPPM.', user.nama);
    }
    return rows.length;
  });
}

// Kepala LPPM: tanda tangan elektronik (satu klik, bisa banyak sekaligus)
async function tandatangani(user, ids) {
  ids = uniqueIds(ids);
  return tx(async (c) => {
    const rows = await kunci(c, ids, 'surat_menunggu_ttd');
    for (const p of rows) {
      await c.query(
        `UPDATE surat_permohonan SET ttd_oleh=$2, ttd_nama=$3, ttd_nip=$4, ttd_jabatan=$5, ttd_at=now() WHERE pengajuan_id=$1`,
        [p.id, user.id, ...snapshot(user)]
      );
      await c.query(`UPDATE pengajuan SET status='surat_diterima_kepala', updated_at=now() WHERE id=$1`, [p.id]);
      await addRiwayat(c, p.id, 'surat_diterima_kepala', 'Surat permohonan ditandatangani Kepala LPPM, siap dicetak dan dikirim ke Keuangan.', user.nama);
    }
    return rows.length;
  });
}

// Staf LPPM: surat sudah diterima Keuangan (offline) -> Proses Pencairan
async function prosesPencairan(user, ids, catatan) {
  ids = uniqueIds(ids);
  catatan = String(catatan || '').trim().slice(0, 500);
  return tx(async (c) => {
    const rows = await kunci(c, ids, 'surat_diterima_kepala');
    for (const p of rows) {
      await c.query(`UPDATE pengajuan SET status='proses_pencairan', updated_at=now() WHERE id=$1`, [p.id]);
      await addRiwayat(c, p.id, 'proses_pencairan', `Surat diterima Keuangan, proses pencairan.${catatan ? ' ' + catatan : ''}`, user.nama);
    }
    return rows.length;
  });
}

module.exports = { AlurError, buatNota, periksa, lengkapi, buatSurat, paraf, tandatangani, prosesPencairan, uniqueIds };
