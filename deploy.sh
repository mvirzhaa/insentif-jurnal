#!/usr/bin/env bash
set -e

# Script pembaruan aplikasi di server
# Jalankan: bash deploy.sh

echo "=========================================="
echo " Memperbarui Aplikasi Insentif Jurnal LPPM"
echo "=========================================="

APP_DIR="/var/www/insentif-jurnal"
cd "$APP_DIR"

echo ">> 1. Menarik commit terbaru dari GitHub..."
git pull origin main

echo ">> 2. Memasang dependensi produksi..."
npm install --omit=dev

echo ">> 3. Menjalankan migrasi database..."
npm run migrate

echo ">> 4. Mereload PM2 (zero-downtime)..."
if pm2 describe insentif-jurnal > /dev/null 2>&1; then
    pm2 reload ecosystem.config.cjs --update-env
else
    pm2 start ecosystem.config.cjs
fi
pm2 save

echo "=========================================="
echo " Selesai! Aplikasi berhasil diperbarui.   "
echo "=========================================="

