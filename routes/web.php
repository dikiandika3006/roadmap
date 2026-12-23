<?php

use App\Models\User;
use App\Support\ApkStore;
use App\Support\DeployInfo;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Route;

// Website Roadmap: satu halaman, data diambil lewat /api seperti aplikasi Android.
Route::get('/', fn () => view('app', ['boot' => [
    'api' => url('/api'),
    'assets' => asset('assets'),
    'googleClientId' => config('services.google.client_ids')[0] ?? '',
    'apk' => ApkStore::summary(),
    'unduh' => url('/unduh'),
    'deploy' => DeployInfo::get(),
]]));

// Halaman unduh aplikasi Android, tanpa login: https://roadmap.djitu.id/unduh
Route::get('/unduh', fn () => view('unduh', ['apk' => ApkStore::summary()]));
Route::get('/unduh/apk', function () {
    $apk = ApkStore::summary();
    abort_if(! $apk, 404);

    return redirect($apk['url']);
});

// APK untuk unduh dan update otomatis aplikasi (dibaca Android dari /apk/versi.json).
Route::get('/apk/versi.json', function () {
    $v = ApkStore::current();
    abort_if(! $v, 404);
    unset($v['uploaded_at']);

    return response()->json($v, 200, ['Cache-Control' => 'no-cache'], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
});
Route::get('/apk/{file}', function (string $file) {
    abort_unless(preg_match('/^[0-9A-Za-z._-]+\.apk$/', $file) && is_file(ApkStore::path($file)), 404);

    return response()->download(ApkStore::path($file), $file, ['Content-Type' => 'application/vnd.android.package-archive']);
});

// Halaman reset password dari tautan email "lupa password".
Route::get('/reset-password/{token}', fn (Request $request, string $token) => view('reset-password', [
    'token' => $token,
    'email' => (string) $request->query('email'),
]))->name('password.reset');

Route::post('/reset-password', function (Request $request) {
    $request->validate([
        'token' => ['required'],
        'email' => ['required', 'email'],
        'password' => ['required', 'string', 'min:8', 'confirmed'],
    ], [
        'password.confirmed' => 'Konfirmasi password tidak sama.',
        'password.min' => 'Password minimal 8 karakter.',
    ]);

    $status = Password::reset(
        $request->only('email', 'password', 'password_confirmation', 'token'),
        function (User $user, string $password) {
            $user->forceFill(['password' => $password])->save();
            $user->tokens()->delete(); // keluarkan semua perangkat
        }
    );

    return $status === Password::PASSWORD_RESET
        ? view('reset-password', ['done' => true])
        : back()->withErrors(['email' => 'Tautan reset tidak valid atau sudah kedaluwarsa.'])->withInput();
})->name('password.update');
