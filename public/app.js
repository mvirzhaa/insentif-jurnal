// Perilaku kecil di sisi browser (tanpa library). Dimuat dari file sendiri agar sesuai CSP.
(function () {
  // Pilih semua pada tabel
  document.querySelectorAll('[data-semua]').forEach(function (master) {
    master.addEventListener('change', function () {
      var form = master.closest('form');
      form.querySelectorAll('input[name="ids"]').forEach(function (cb) { cb.checked = master.checked; });
      refresh(form);
    });
  });

  // Tombol aksi massal hanya aktif bila ada yang dipilih
  function refresh(form) {
    var btn = form.querySelector('[data-butuh-pilihan]');
    if (!btn) return;
    btn.disabled = !form.querySelector('input[name="ids"]:checked');
  }
  document.querySelectorAll('form').forEach(function (form) {
    if (!form.querySelector('[data-butuh-pilihan]')) return;
    refresh(form);
    form.addEventListener('change', function () { refresh(form); });
  });

  // Konfirmasi sebelum tindakan yang tidak bisa dibatalkan + cegah klik ganda
  document.querySelectorAll('form[data-konfirmasi]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (!window.confirm(form.getAttribute('data-konfirmasi'))) { e.preventDefault(); return; }
      form.querySelectorAll('button[type="submit"]').forEach(function (b) { b.disabled = true; });
    });
  });

  // Form pemeriksaan: alasan wajib untuk Pending/Ditolak
  document.querySelectorAll('form[data-periksa]').forEach(function (form) {
    var area = form.querySelector('textarea');
    form.addEventListener('change', function () {
      var pilih = form.querySelector('input[name="keputusan"]:checked');
      area.required = !!pilih && pilih.value !== 'diterima';
    });
    form.addEventListener('submit', function (e) {
      var pilih = form.querySelector('input[name="keputusan"]:checked');
      if (pilih && !window.confirm('Simpan hasil pemeriksaan: ' + pilih.value.toUpperCase() + '?')) e.preventDefault();
    });
  });

  document.querySelectorAll('[data-cetak]').forEach(function (b) {
    b.addEventListener('click', function () { window.print(); });
  });
})();
