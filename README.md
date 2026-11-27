# Aplikasi Insentif Jurnal LPPM

Aplikasi web (Node.js + Express + EJS + PostgreSQL) untuk mengelola pengajuan insentif jurnal dosen, dari berkas fisik diterima staf LPPM sampai proses pencairan.

## Alur

| # | Pelaku | Tindakan | Status setelahnya |
|---|--------|----------|-------------------|
| 1 | Staf LPPM | Input nama pengaju, judul jurnal, NIDN, topik penelitian, prodi. Sistem menerbitkan **token** (`INS-XXXX-XXXX`) dan tanda terima yang bisa dicetak | Diterima Staf LPPM |
| 2 | Kepala LPPM | Memilih satu atau beberapa pengajuan, klik **Buat Nota Dinas** (nomor otomatis, ditandatangani elektronik) ke Kepala Pusat Pengelolaan Jurnal dan HKI | Menunggu Pemeriksaan Kepala Pusat |
| 3 | Kepala Pusat | Mengunduh nota dinas (PDF), memeriksa berkas fisik, lalu memilih **Diterima / Pending / Ditolak** + komentar (wajib untuk pending dan ditolak) | Diterima Kepala Pusat / Pending / Ditolak |
| 3a | Staf LPPM | Bila **Pending**: tandai berkas sudah dilengkapi, kembali ke langkah 3. **Ditolak** bersifat final, alasannya tampil di cek token | |
| 4 | Staf LPPM | Satu klik **Buat surat permohonan pencairan** ke Rektor (nomor otomatis) | Surat Menunggu Paraf Kepala Pusat |
| 5 | Kepala Pusat | Satu klik **Paraf** | Surat Menunggu TTD Kepala LPPM |
| 6 | Kepala LPPM | Satu klik **Tanda tangani** (QR verifikasi tertanam di PDF) | Surat Diterima Kepala LPPM (bisa dicetak) |
| 7 | Staf LPPM | Setelah surat diajukan ke Rektor secara offline, ubah status | Surat Sudah Diajukan ke Rektor |

Pengaju memantau progres di `/cek` dengan memasukkan token (tanpa login). NIDN disensor di halaman itu.

## Nomor surat otomatis

Format `001/LPPM/UIKA/XI/2026` = urutan / kode unit / kode institusi / bulan (romawi) / tahun.
Nota Dinas dan Surat Permohonan memakai **satu urutan bersama**, reset tiap 1 Januari. Penomoran memakai penghitung di database yang dikunci per transaksi, sehingga tidak ada nomor ganda atau terlompat meskipun dua orang membuat surat bersamaan (diuji). Tanggal dan bulan mengikuti zona waktu Asia/Jakarta.

## QR verifikasi

Setiap PDF memuat QR ke `BASE_URL/verifikasi/<kode>` (halaman publik tanpa login). Penerima surat memindainya dan melihat nomor, tanggal, nama pejabat yang memaraf/menandatangani, beserta waktunya. Surat yang belum ditandatangani Kepala LPPM tampil sebagai **BELUM LENGKAP** (draf, ada watermark DRAFT di PDF-nya).

## Menjalankan

```bash
npm install
createdb insentif_jurnal
cp .env.example .env        # isi DATABASE_URL, SESSION_SECRET, BASE_URL
npm run seed                # membuat akun awal, kata sandi ditampilkan sekali di layar
npm start                   # migrasi otomatis, buka http://localhost:3000
```

Login pertama sebagai `admin`, lalu di menu **Pengguna** isi nama lengkap (beserta gelar), NIP, dan jabatan untuk akun Kepala LPPM dan Kepala Pusat: data itu yang dicetak di PDF. Tambahkan akun staf sesuai kebutuhan.

## Peran

`staf` (Staf LPPM), `kepala_lppm`, `kepala_pusat`, `admin` (kelola akun, hanya-lihat untuk pengajuan).

## Konfigurasi (`.env`)

| Variabel | Fungsi |
|----------|--------|
| `DATABASE_URL`, `SESSION_SECRET` | Koneksi PostgreSQL dan kunci sesi (wajib diganti di produksi) |
| `BASE_URL` | Alamat publik aplikasi, dipakai isi QR. **Harus benar** sebelum mencetak surat resmi |
| `COOKIE_SECURE=true`, `TRUST_PROXY=1` | Dipakai bila di belakang nginx dengan HTTPS |
| `INSTITUSI_NAMA/KODE`, `UNIT_NAMA/KODE`, `PUSAT_NAMA`, `ALAMAT_KOP`, `KOTA_SURAT` | Kop surat dan komponen nomor surat |

Contoh nginx: `proxy_pass http://127.0.0.1:3000;` dengan header `Host` dan `X-Forwarded-Proto` diteruskan. Jalankan dengan pm2/systemd.

## Keamanan

Kata sandi di-hash bcrypt, sesi disimpan di PostgreSQL, token CSRF di setiap form POST, pembatasan percobaan login dan cek token, header keamanan (helmet, CSP tanpa skrip inline), seluruh tindakan alur memakai kunci baris + pengecekan status sehingga klik ganda atau dua pejabat bersamaan tidak merusak data.

## Tes

```bash
createdb insentif_jurnal_test    # atau set TEST_DATABASE_URL
npm test
```
5 tes integrasi terhadap PostgreSQL: alur penuh sampai pencairan, hak akses/CSRF, kelola pengguna, render semua halaman per peran, dan konkurensi nomor surat. **Catatan:** tes mengosongkan database tes.

## Mengubah isi surat

Redaksi nota dinas dan surat permohonan ada di `src/pdf.js` (fungsi `notaDinas` dan `suratPermohonan`). Sesuaikan dengan format resmi kampus bila perlu.
