const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const config = require('./config');
const { tanggalPanjang, waktuWib } = require('./format');

const M = 60; // margin kiri/kanan
const FOOT = 62; // jarak footer dari tepi bawah

const verifikasiUrl = (kode) => `${config.baseUrl}/verifikasi/${kode}`;
const qrBuffer = (kode) => QRCode.toBuffer(verifikasiUrl(kode), { margin: 1, width: 240, errorCorrectionLevel: 'M' });

function newDoc(title) {
  return new PDFDocument({
    size: 'A4',
    margins: { top: 50, bottom: 40, left: M, right: M },
    info: { Title: title, Author: config.unitNama, Creator: 'Aplikasi Insentif Jurnal' },
  });
}

const contentWidth = (doc) => doc.page.width - M * 2;

function kop(doc) {
  doc.font('Times-Bold').fontSize(15).fillColor('#000').text(config.institusiNama.toUpperCase(), M, 50, { align: 'center', width: contentWidth(doc) });
  doc.fontSize(11.5).text(config.unitNama.toUpperCase(), { align: 'center', width: contentWidth(doc) });
  doc.font('Times-Roman').fontSize(9).text(config.alamat, { align: 'center', width: contentWidth(doc) });
  const y = doc.y + 5;
  doc.lineWidth(1.6).moveTo(M, y).lineTo(doc.page.width - M, y).stroke();
  doc.lineWidth(0.5).moveTo(M, y + 3).lineTo(doc.page.width - M, y + 3).stroke();
  doc.x = M;
  doc.y = y + 16;
}

function watermark(doc, teks) {
  doc.save();
  doc.rotate(-40, { origin: [doc.page.width / 2, doc.page.height / 2] });
  doc.font('Helvetica-Bold').fontSize(80).fillColor('#c8c8c8').opacity(0.35)
    .text(teks, 0, doc.page.height / 2 - 40, { width: doc.page.width, align: 'center', lineBreak: false });
  doc.restore();
  doc.fillColor('#000');
}

// Baris "Label : isi" dengan isi yang bisa membungkus
function kv(doc, label, value, { labelW = 78, size = 11 } = {}) {
  doc.font('Times-Roman').fontSize(size).fillColor('#000');
  const y = doc.y;
  doc.text(label, M, y, { width: labelW });
  doc.text(':', M + labelW, y, { width: 10 });
  doc.text(String(value || '-'), M + labelW + 12, y, { width: contentWidth(doc) - labelW - 12 });
  doc.x = M;
}

function ensureSpace(doc, needed) {
  if (doc.y + needed > doc.page.height - 50) {
    doc.addPage();
    doc.x = M;
    doc.y = 60;
  }
}

function table(doc, cols, headers, rows) {
  const pad = 4;
  const row = (cells, { bold = false, fill = false } = {}) => {
    doc.font(bold ? 'Times-Bold' : 'Times-Roman').fontSize(9);
    const h = Math.max(...cells.map((t, i) => doc.heightOfString(String(t), { width: cols[i].w - pad * 2 }))) + pad * 2;
    if (doc.y + h > doc.page.height - 70) {
      doc.addPage();
      doc.y = 60;
      if (!bold) row(headers, { bold: true, fill: true });
    }
    const y = doc.y;
    let x = M;
    cells.forEach((t, i) => {
      if (fill) doc.rect(x, y, cols[i].w, h).fillAndStroke('#eeeeee', '#444444');
      else doc.rect(x, y, cols[i].w, h).lineWidth(0.5).stroke('#444444');
      doc.fillColor('#000').font(bold ? 'Times-Bold' : 'Times-Roman').fontSize(9)
        .text(String(t), x + pad, y + pad, { width: cols[i].w - pad * 2, align: cols[i].align || 'left' });
      x += cols[i].w;
    });
    doc.x = M;
    doc.y = y + h;
  };
  row(headers, { bold: true, fill: true });
  rows.forEach((r) => row(r));
  doc.fillColor('#000');
}

// Kotak tanda tangan elektronik dengan QR verifikasi
function blokTtd(doc, { x, y, w, judul, nama, nip, jabatan, waktu, qr, belum }) {
  doc.font('Times-Roman').fontSize(11).fillColor('#000').text(judul, x, y, { width: w, align: 'center' });
  const qy = y + 20;
  const size = 74;
  const qx = x + (w - size) / 2;
  if (belum) {
    doc.save().dash(3, { space: 2 }).rect(qx - 12, qy, size + 24, size).lineWidth(0.6).stroke('#888888').undash().restore();
    doc.font('Times-Italic').fontSize(8.5).fillColor('#777777')
      .text('(menunggu tanda tangan elektronik)', qx - 6, qy + size / 2 - 10, { width: size + 12, align: 'center' });
    doc.fillColor('#000');
  } else {
    doc.image(qr, qx, qy, { width: size });
  }
  let ny = qy + size + 4;
  doc.font('Times-Bold').fontSize(11).fillColor('#000').text(nama || '..............................', x, ny, { width: w, align: 'center', underline: !!nama });
  ny = doc.y;
  doc.font('Times-Roman').fontSize(9.5);
  if (nip && nip !== '-') doc.text(`NIP. ${nip}`, x, ny, { width: w, align: 'center' });
  if (!belum) {
    doc.font('Times-Italic').fontSize(8).fillColor('#444444')
      .text(`Ditandatangani elektronik\n${waktu}`, x, doc.y + 1, { width: w, align: 'center' });
    doc.fillColor('#000');
  }
  void jabatan;
}

function footer(doc, kode, teks) {
  doc.font('Helvetica').fontSize(7.5).fillColor('#666666')
    .text(`${teks} Keaslian dokumen dapat diperiksa dengan memindai kode QR atau membuka: ${verifikasiUrl(kode)}`,
      M, doc.page.height - FOOT, { width: contentWidth(doc), align: 'center', lineBreak: true, height: 24 });
  doc.fillColor('#000');
}

// ---------------------------------------------------------------- Nota Dinas
async function notaDinas(nota, items) {
  const doc = newDoc(`Nota Dinas ${nota.nomor}`);
  const qr = await qrBuffer(nota.kode_verifikasi);
  kop(doc);

  doc.font('Times-Bold').fontSize(13).text('NOTA DINAS', M, doc.y, { align: 'center', width: contentWidth(doc), underline: true });
  doc.font('Times-Roman').fontSize(11).text(`Nomor: ${nota.nomor}`, { align: 'center', width: contentWidth(doc) });
  doc.moveDown(1);

  kv(doc, 'Yth.', `Kepala ${config.pusatNama}`); doc.moveDown(0.3);
  kv(doc, 'Dari', 'Kepala LPPM'); doc.moveDown(0.3);
  kv(doc, 'Tanggal', tanggalPanjang(nota.tanggal)); doc.moveDown(0.3);
  kv(doc, 'Perihal', 'Pemeriksaan Berkas Fisik Pengajuan Insentif Jurnal');
  doc.moveDown(0.5);
  const yl = doc.y;
  doc.lineWidth(0.6).moveTo(M, yl).lineTo(doc.page.width - M, yl).stroke();
  doc.y = yl + 10;

  doc.font('Times-Roman').fontSize(11)
    .text(`Bersama nota dinas ini, LPPM menyampaikan berkas fisik pengajuan insentif jurnal sebanyak ${items.length} berkas dengan rincian berikut. ` +
      'Mohon dilakukan pemeriksaan atas kelengkapan dan keabsahan berkas, kemudian hasilnya (diterima, ditolak, atau pending beserta alasannya) disampaikan kepada LPPM untuk ditindaklanjuti.',
      M, doc.y, { align: 'justify', width: contentWidth(doc) });
  doc.moveDown(0.8);

  const cols = [
    { w: 24, align: 'center' }, { w: 92 }, { w: 62 }, { w: 72 }, { w: 133 }, { w: 100 },
  ];
  table(doc, cols,
    ['No', 'Nama Pengaju', 'NIDN', 'Program Studi', 'Judul Jurnal', 'Topik Penelitian'],
    items.map((p, i) => [i + 1, p.nama_pengaju, p.nidn, p.prodi, p.judul_jurnal, p.topik_penelitian]));
  doc.moveDown(0.8);

  // Kalimat penutup dan tanda tangan tidak boleh terpisah halaman
  ensureSpace(doc, 215);
  doc.font('Times-Roman').fontSize(11)
    .text('Demikian nota dinas ini disampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.',
      M, doc.y, { align: 'justify', width: contentWidth(doc) });

  const w = 200;
  blokTtd(doc, {
    x: doc.page.width - M - w, y: doc.y + 14, w, judul: 'Kepala LPPM,',
    nama: nota.ttd_nama, nip: nota.ttd_nip, jabatan: nota.ttd_jabatan, waktu: waktuWib(nota.ttd_at), qr,
  });
  footer(doc, nota.kode_verifikasi, 'Nota dinas ini ditandatangani secara elektronik.');
  return doc;
}

// ---------------------------------------------------------------- Surat Permohonan Pencairan
async function suratPermohonan(s, p) {
  const doc = newDoc(`Surat Permohonan Pencairan ${s.nomor}`);
  const lengkap = !!s.ttd_at;
  const qr = await qrBuffer(s.kode_verifikasi);
  if (!lengkap) watermark(doc, 'DRAFT');
  kop(doc);

  // Nomor / Lampiran / Hal (kiri) dan tempat-tanggal (kanan)
  const top = doc.y;
  kv(doc, 'Nomor', s.nomor); doc.moveDown(0.2);
  kv(doc, 'Lampiran', '-'); doc.moveDown(0.2);
  kv(doc, 'Hal', 'Permohonan Pencairan Insentif Publikasi Jurnal');
  const bottom = doc.y;
  doc.font('Times-Roman').fontSize(11).text(`${config.kota}, ${tanggalPanjang(s.tanggal)}`, doc.page.width - M - 150, top, { width: 150, align: 'right' });
  doc.y = Math.max(bottom, doc.y) + 14;
  doc.x = M;

  doc.font('Times-Roman').fontSize(11);
  doc.text('Yth. Rektor', M, doc.y);
  doc.text(config.institusiNama);
  doc.text('di Tempat');
  doc.moveDown(0.9);
  doc.text('Dengan hormat,', M, doc.y);
  doc.moveDown(0.5);
  doc.text(
    `Berdasarkan hasil pemeriksaan berkas fisik oleh ${config.pusatNama}` +
    `${p.nota_nomor ? ` (Nota Dinas Nomor ${p.nota_nomor})` : ''}, dengan ini kami mengajukan permohonan pencairan insentif publikasi jurnal ilmiah atas nama dosen berikut:`,
    M, doc.y, { align: 'justify', width: contentWidth(doc) });
  doc.moveDown(0.7);

  const ind = 18;
  doc.x = M;
  const kvIndent = (label, val) => {
    doc.font('Times-Roman').fontSize(11);
    const y = doc.y;
    doc.text(label, M + ind, y, { width: 100 });
    doc.text(':', M + ind + 100, y, { width: 10 });
    doc.text(val, M + ind + 112, y, { width: contentWidth(doc) - ind - 112 });
    doc.x = M;
    doc.moveDown(0.25);
  };
  kvIndent('Nama', p.nama_pengaju);
  kvIndent('NIDN', p.nidn);
  kvIndent('Program Studi', p.prodi);
  kvIndent('Topik Penelitian', p.topik_penelitian);
  kvIndent('Judul Jurnal', p.judul_jurnal);
  doc.moveDown(0.6);

  doc.font('Times-Roman').fontSize(11)
    .text('Berkas pengajuan tersebut telah dinyatakan lengkap dan diterima. Mohon kiranya Bapak/Ibu Rektor berkenan menyetujui dan memproses pencairan insentif dimaksud melalui bagian Keuangan.',
      M, doc.y, { align: 'justify', width: contentWidth(doc) });
  doc.moveDown(0.6);
  doc.text('Demikian permohonan ini kami sampaikan. Atas perhatian dan persetujuannya, kami ucapkan terima kasih.',
    M, doc.y, { align: 'justify', width: contentWidth(doc) });

  ensureSpace(doc, 185);
  const y0 = doc.y + 14;

  // Kanan: tanda tangan Kepala LPPM
  const w = 200;
  blokTtd(doc, {
    x: doc.page.width - M - w, y: y0, w, judul: 'Kepala LPPM,',
    nama: s.ttd_nama, nip: s.ttd_nip, jabatan: s.ttd_jabatan, waktu: waktuWib(s.ttd_at), qr, belum: !lengkap,
  });

  // Kiri: kotak paraf Kepala Pusat
  const bx = M, bw = 190, bh = 74, by = y0 + 20;
  doc.font('Times-Roman').fontSize(10).fillColor('#000').text('Paraf Kepala Pusat Pengelolaan Jurnal dan HKI:', bx, y0, { width: bw });
  doc.rect(bx, by + 10, bw, bh).lineWidth(0.6).stroke('#555555');
  if (s.paraf_at) {
    doc.font('Times-Bold').fontSize(10).fillColor('#1a5c2e').text('DIPARAF ELEKTRONIK', bx + 6, by + 18, { width: bw - 12, align: 'center' });
    doc.font('Times-Roman').fontSize(9.5).fillColor('#000').text(s.paraf_nama || '', bx + 6, doc.y + 2, { width: bw - 12, align: 'center' });
    doc.font('Times-Italic').fontSize(8).fillColor('#444444').text(waktuWib(s.paraf_at), bx + 6, doc.y + 1, { width: bw - 12, align: 'center' });
  } else {
    doc.font('Times-Italic').fontSize(8.5).fillColor('#777777').text('(menunggu paraf elektronik)', bx + 6, by + 10 + bh / 2 - 6, { width: bw - 12, align: 'center' });
  }
  doc.fillColor('#000');

  footer(doc, s.kode_verifikasi,
    lengkap ? 'Surat ini ditandatangani secara elektronik.' : 'DRAFT: surat belum ditandatangani Kepala LPPM.');
  return doc;
}

module.exports = { notaDinas, suratPermohonan, verifikasiUrl };
