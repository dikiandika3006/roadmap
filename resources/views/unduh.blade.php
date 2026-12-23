<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#10233C">
    <title>Unduh Roadmap untuk Android</title>
    <link rel="icon" href="{{ asset('assets/logo.svg') }}" type="image/svg+xml">
    <link rel="stylesheet" href="{{ asset('assets/app.css') }}?v={{ filemtime(public_path('assets/app.css')) }}">
</head>
<body>
<main class="login" style="justify-content:center">
    <img src="{{ asset('assets/logo.svg') }}" alt="" width="72" height="72">
    <div class="col gap6">
        <span class="t-big">Roadmap untuk Android</span>
        <span class="muted">Jalan sepuluh tahun ke bebas finansial. Akun dan datanya sama dengan website.</span>
    </div>
    @if ($apk)
        <a class="btn" style="text-decoration:none" href="{{ $apk['url'] }}" download>Unduh APK versi {{ $apk['version'] }} ({{ str_replace('.', ',', (string) $apk['size']) }} MB)</a>
        @if ($apk['notes'] !== '')
            <div class="panel"><span class="t-smallb">Yang baru</span><span class="t-small muted">{{ $apk['notes'] }}</span></div>
        @endif
        <div class="panel">
            <span class="t-head">Cara memasang</span>
            <ol class="muted" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
                <li>Ketuk tombol unduh di atas.</li>
                <li>Buka file <b>Roadmap-{{ $apk['version'] }}.apk</b> dari notifikasi atau folder Download.</li>
                <li>Jika diminta, izinkan "Instal aplikasi tak dikenal" untuk browser Anda, lalu kembali dan ketuk <b>Instal</b>.</li>
                <li>Buka Roadmap, masuk dengan akun website atau Google.</li>
            </ol>
            <span class="t-small muted">Versi baru berikutnya ditawarkan otomatis dari dalam aplikasi.</span>
        </div>
    @else
        <div class="panel"><span class="muted">APK belum tersedia. Coba lagi nanti.</span></div>
    @endif
    <a class="btn-text center" style="text-decoration:none" href="{{ url('/') }}">Buka Roadmap di browser</a>
</main>
</body>
</html>
