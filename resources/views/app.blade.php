<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#10233C">
    <title>Roadmap · Jalan sepuluh tahun ke bebas finansial</title>
    <link rel="icon" href="{{ asset('assets/logo.svg') }}" type="image/svg+xml">
    <link rel="preload" href="{{ asset('fonts/pjs_700.ttf') }}" as="font" type="font/ttf" crossorigin>
    <link rel="stylesheet" href="{{ asset('assets/app.css') }}?v={{ filemtime(public_path('assets/app.css')) }}">
    <link rel="stylesheet" href="{{ asset('assets/pos.css') }}?v={{ filemtime(public_path('assets/pos.css')) }}">
    <script>
        window.ROADMAP = @json($boot);
    </script>
    @if ($boot['googleClientId'])
        <script src="https://accounts.google.com/gsi/client" async defer></script>
    @endif
</head>
<body>
<div id="app">
    <div class="splash">
        <img src="{{ asset('assets/logo.svg') }}" alt="" width="120" height="120">
        <h1>Roadmap</h1>
        <p>Jalan sepuluh tahun ke bebas finansial</p>
    </div>
</div>
<noscript><p style="padding:24px">Aktifkan JavaScript untuk memakai Roadmap.</p></noscript>
<script src="{{ asset('assets/pos.js') }}?v={{ filemtime(public_path('assets/pos.js')) }}"></script>
<script src="{{ asset('assets/app.js') }}?v={{ filemtime(public_path('assets/app.js')) }}"></script>
</body>
</html>
