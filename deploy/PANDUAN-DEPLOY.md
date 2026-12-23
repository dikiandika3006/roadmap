# Deploy Roadmap ke Hostinger

Alamat akhir: **https://roadmap.djitu.id**
Satu repo ini berisi website dan API sekaligus. Aplikasi Android (repo `roadmapandroid`) memanggil `https://roadmap.djitu.id/api/...`.

## 1. Subdomain
hPanel → **Domains → Subdomains** → buat `roadmap` untuk domain `djitu.id`.
Catat foldernya, biasanya `public_html/roadmap`. Folder itu harus **kosong** sebelum langkah 3.

## 2. Database
1. hPanel → **Databases → MySQL Databases** → buat database dan user baru. Catat nama database, user, dan password.
2. hPanel → **phpMyAdmin** → pilih database tadi → tab **Import** → pilih `deploy/schema.sql` → **Go**.

## 3. Pasang kode lewat Git
hPanel → **Advanced → Git**:
- Repository: `https://github.com/dikiandika3006/roadmap.git` (kalau repo private, salin *SSH key* dari halaman ini ke GitHub → repo → Settings → Deploy keys, lalu pakai alamat `git@github.com:dikiandika3006/roadmap.git`)
- Branch: `main`
- Directory: folder subdomain dari langkah 1 (mis. `public_html/roadmap`)

Klik **Create**, lalu **Deploy**. Folder `vendor` ikut di repo, jadi tidak perlu Composer atau SSH.
Agar update otomatis setiap push, aktifkan **Auto Deployment** dan pasang webhook yang diberikan Hostinger di GitHub (Settings → Webhooks).

## 4. File .env
File Manager → folder subdomain → buat file `.env` dengan isi berikut, lalu ganti bagian `ISI_...`:

```
APP_NAME=Roadmap
APP_ENV=production
APP_KEY=ISI_APP_KEY
APP_DEBUG=false
APP_URL=https://roadmap.djitu.id
APP_LOCALE=id

LOG_CHANNEL=single
LOG_LEVEL=error

DB_CONNECTION=mysql
DB_HOST=localhost
DB_PORT=3306
DB_DATABASE=ISI_NAMA_DATABASE
DB_USERNAME=ISI_USER_DATABASE
DB_PASSWORD=ISI_PASSWORD_DATABASE

SESSION_DRIVER=file
CACHE_STORE=database
QUEUE_CONNECTION=sync

MAIL_MAILER=log
MAIL_FROM_ADDRESS="noreply@djitu.id"
MAIL_FROM_NAME="Roadmap"

GOOGLE_CLIENT_ID=987405571378-jdc4sqt2s3bp2m3hhal9u9ic10m1pcr5.apps.googleusercontent.com

# Email akun Anda di website; hanya akun ini yang melihat menu Upload APK
ADMIN_EMAILS=ISI_EMAIL_ANDA
```

`APP_KEY`: jalankan `php artisan key:generate --show` di laptop (folder `C:\laragon\www\roadmap`) lalu salin hasilnya (diawali `base64:`). Jangan pakai kunci dari `.env` lokal.

## 5. Versi PHP dan SSL
- hPanel → **Advanced → PHP Configuration** → pilih **PHP 8.3** atau lebih baru.
- hPanel → **Security → SSL** → pastikan SSL aktif untuk `roadmap.djitu.id` (aplikasi Android hanya mau HTTPS).

## 6. Cek
- Buka https://roadmap.djitu.id → muncul halaman masuk Roadmap.
- Daftar akun → isi rencana tampil → catat satu transaksi → buka aplikasi Android, masuk dengan akun yang sama → catatan ikut muncul.

## Login Google (opsional)
Google Cloud Console → **APIs & Services → Credentials** → Client ID tipe *Web application* yang dipakai di atas →
**Authorized JavaScript origins** → tambahkan `https://roadmap.djitu.id`. Tanpa ini tombol Google di website gagal; di Android tetap jalan.

## Email lupa password (opsional, bisa menyusul)
hPanel → **Emails** → buat `noreply@djitu.id`, lalu ubah di `.env`:

```
MAIL_MAILER=smtp
MAIL_HOST=smtp.hostinger.com
MAIL_PORT=465
MAIL_SCHEME=smtps
MAIL_USERNAME=noreply@djitu.id
MAIL_PASSWORD=ISI_PASSWORD_EMAIL
```

## Rilis APK baru
1. Di `roadmapandroid`: naikkan `versionCode`/`versionName` di `app/build.gradle.kts`, klik dua kali `buat-apk-roadmap.bat`.
2. Buka https://roadmap.djitu.id → masuk dengan akun admin → menu **Akun** → **Upload APK baru** → pilih `roadmapandroid\rilis\Roadmap-x.y.z.apk` → **Upload APK**.
   Versi dibaca otomatis dari file. Halaman https://roadmap.djitu.id/unduh langsung memakai APK baru, dan HP yang sudah terpasang Roadmap ditawari update.

APK disimpan di `storage/app/apk` di server (tidak ikut Git), jadi deploy kode tidak menghapusnya.
