<?php

return [
    // Email akun yang boleh mengunggah APK lewat website (pisahkan koma).
    'admins' => array_values(array_filter(array_map(fn ($e) => strtolower(trim($e)), explode(',', (string) env('ADMIN_EMAILS', ''))))),
];
