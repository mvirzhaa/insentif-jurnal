// Definisi status pengajuan dan tampilannya.
// selesai = jumlah tahap publik yang sudah tuntas (untuk garis waktu di halaman cek token).

const STATUS = {
  diterima_staf: {
    label: 'Diterima Staf LPPM', tone: 'info', selesai: 1,
    publik: 'Berkas fisik sudah diterima staf LPPM dan menunggu nota dinas Kepala LPPM.',
  },
  nota_dinas: {
    label: 'Menunggu Pemeriksaan Kepala Pusat', tone: 'info', selesai: 1,
    publik: 'Berkas sedang diperiksa oleh Kepala Pusat Pengelolaan Jurnal dan HKI.',
  },
  pending: {
    label: 'Pending', tone: 'warn', selesai: 1,
    publik: 'Pemeriksaan berkas pending. Mohon lengkapi sesuai catatan di bawah dan hubungi staf LPPM.',
  },
  ditolak: {
    label: 'Ditolak', tone: 'danger', selesai: 1, final: true,
    publik: 'Pengajuan ditolak oleh Kepala Pusat Pengelolaan Jurnal dan HKI. Lihat alasannya di bawah.',
  },
  diterima_pusat: {
    label: 'Diterima Kepala Pusat', tone: 'ok', selesai: 3,
    publik: 'Berkas dinyatakan diterima. Staf LPPM sedang menyiapkan surat permohonan pencairan.',
  },
  surat_menunggu_paraf: {
    label: 'Surat Menunggu Paraf Kepala Pusat', tone: 'info', selesai: 3,
    publik: 'Surat permohonan pencairan ke Rektor menunggu paraf Kepala Pusat.',
  },
  surat_menunggu_ttd: {
    label: 'Surat Menunggu TTD Kepala LPPM', tone: 'info', selesai: 4,
    publik: 'Surat permohonan pencairan sudah diparaf dan menunggu tanda tangan Kepala LPPM.',
  },
  surat_diterima_kepala: {
    label: 'Surat Diterima Kepala LPPM', tone: 'ok', selesai: 5,
    publik: 'Surat permohonan pencairan sudah ditandatangani Kepala LPPM dan diteruskan ke Keuangan.',
  },
  proses_pencairan: {
    label: 'Proses Pencairan', tone: 'ok', selesai: 6, final: true,
    publik: 'Surat sudah diterima bagian Keuangan dan pencairan insentif sedang diproses.',
  },
};

const TAHAP_PUBLIK = [
  'Berkas diterima LPPM',
  'Pemeriksaan berkas oleh Pusat Pengelolaan Jurnal dan HKI',
  'Berkas diterima, surat permohonan pencairan dibuat',
  'Surat diparaf Kepala Pusat',
  'Surat ditandatangani Kepala LPPM',
  'Proses pencairan di Keuangan',
];

const info = (s) => STATUS[s] || { label: s, tone: 'info', selesai: 0, publik: '' };

module.exports = { STATUS, TAHAP_PUBLIK, info };
