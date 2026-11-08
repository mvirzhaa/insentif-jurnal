-- Skema database Aplikasi Insentif Jurnal LPPM (idempotent: aman dijalankan berulang)

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(50)  UNIQUE NOT NULL,
  password_hash TEXT         NOT NULL,
  nama          VARCHAR(150) NOT NULL,
  nip           VARCHAR(50),
  jabatan       VARCHAR(150),
  role          VARCHAR(20)  NOT NULL CHECK (role IN ('admin','staf','kepala_lppm','kepala_pusat')),
  aktif         BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Penghitung nomor surat per tahun (urutan dipakai bersama oleh Nota Dinas dan Surat Permohonan)
CREATE TABLE IF NOT EXISTS nomor_counter (
  tahun    INTEGER PRIMARY KEY,
  terakhir INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS nota_dinas (
  id              SERIAL PRIMARY KEY,
  nomor_urut      INTEGER      NOT NULL,
  tahun           INTEGER      NOT NULL,
  nomor           VARCHAR(80)  UNIQUE NOT NULL,
  tanggal         DATE         NOT NULL,
  kode_verifikasi VARCHAR(40)  UNIQUE NOT NULL,
  dibuat_oleh     INTEGER      REFERENCES users(id),
  ttd_nama        VARCHAR(150) NOT NULL,
  ttd_nip         VARCHAR(50),
  ttd_jabatan     VARCHAR(150),
  ttd_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pengajuan (
  id               SERIAL PRIMARY KEY,
  token            VARCHAR(20)  UNIQUE NOT NULL,
  nama_pengaju     VARCHAR(150) NOT NULL,
  judul_jurnal     TEXT         NOT NULL,
  nidn             VARCHAR(20)  NOT NULL,
  topik_penelitian TEXT         NOT NULL,
  prodi            VARCHAR(150) NOT NULL,
  status           VARCHAR(30)  NOT NULL DEFAULT 'diterima_staf'
    CHECK (status IN ('diterima_staf','nota_dinas','pending','ditolak','diterima_pusat',
                      'surat_menunggu_paraf','surat_menunggu_ttd','surat_diterima_kepala','proses_pencairan')),
  komentar_pusat   TEXT,
  nota_id          INTEGER REFERENCES nota_dinas(id),
  dibuat_oleh      INTEGER REFERENCES users(id),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pengajuan_status ON pengajuan(status);
CREATE INDEX IF NOT EXISTS idx_pengajuan_nota   ON pengajuan(nota_id);

CREATE TABLE IF NOT EXISTS surat_permohonan (
  id              SERIAL PRIMARY KEY,
  pengajuan_id    INTEGER      UNIQUE NOT NULL REFERENCES pengajuan(id),
  nomor_urut      INTEGER      NOT NULL,
  tahun           INTEGER      NOT NULL,
  nomor           VARCHAR(80)  UNIQUE NOT NULL,
  tanggal         DATE         NOT NULL,
  kode_verifikasi VARCHAR(40)  UNIQUE NOT NULL,
  dibuat_oleh     INTEGER      REFERENCES users(id),
  paraf_oleh      INTEGER      REFERENCES users(id),
  paraf_nama      VARCHAR(150),
  paraf_nip       VARCHAR(50),
  paraf_jabatan   VARCHAR(150),
  paraf_at        TIMESTAMPTZ,
  ttd_oleh        INTEGER      REFERENCES users(id),
  ttd_nama        VARCHAR(150),
  ttd_nip         VARCHAR(50),
  ttd_jabatan     VARCHAR(150),
  ttd_at          TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS riwayat (
  id           SERIAL PRIMARY KEY,
  pengajuan_id INTEGER      NOT NULL REFERENCES pengajuan(id) ON DELETE CASCADE,
  status       VARCHAR(30)  NOT NULL,
  keterangan   TEXT,
  oleh_nama    VARCHAR(150),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_riwayat_pengajuan ON riwayat(pengajuan_id, id);
