<?php

// Front controller untuk hosting tanpa akses document root ke /public
// (folder subdomain di Hostinger langsung berisi repo ini).

// Deploy Git tidak menjalankan artisan, jadi cache route/config yang lebih
// tua dari kode (routes/, config/, .env) dibuang otomatis agar perubahan langsung terpakai.
(function () {
    $caches = glob(__DIR__.'/bootstrap/cache/{config,routes-v7,events}.php', GLOB_BRACE) ?: [];
    if (! $caches) {
        return;
    }
    $newest = 0;
    foreach (array_merge(glob(__DIR__.'/routes/*.php') ?: [], glob(__DIR__.'/config/*.php') ?: [], [__DIR__.'/.env']) as $f) {
        $newest = max($newest, @filemtime($f) ?: 0);
    }
    foreach ($caches as $c) {
        if (filemtime($c) < $newest) {
            @unlink($c);
            if (function_exists('opcache_invalidate')) {
                @opcache_invalidate($c, true);
            }
        }
    }
})();

require __DIR__.'/public/index.php';
