# Roadmap (website + API)

Jalan sepuluh tahun ke bebas finansial. Laravel 13, tanpa build frontend.

- Website: `resources/views/app.blade.php` + `public/assets/app.js` (satu halaman, port dari aplikasi Android).
- API untuk website dan aplikasi Android ([roadmapandroid](https://github.com/dikiandika3006/roadmapandroid)): `routes/api.php`
  - `POST /api/register`, `/api/login`, `/api/login/google`, `/api/forgot-password`
  - `POST /api/sync` (offline-first, entitas `rm_config`, `rm_entry`, `rm_balance`), `/api/logout`, `GET/PUT /api/me`
- APK: diunggah admin lewat website (menu Akun), disimpan di `storage/app/apk`, dilayani di `/apk/versi.json` dan halaman unduh `/unduh`.

## Lokal (Laragon)

```
copy .env.example .env
php artisan key:generate
type nul > database\database.sqlite
php artisan migrate
php artisan serve
```

Tes: `php artisan test`

## Deploy
Lihat [deploy/PANDUAN-DEPLOY.md](deploy/PANDUAN-DEPLOY.md).
