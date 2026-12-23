<?php

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Route;

// Website Roadmap: satu halaman, data diambil lewat /api seperti aplikasi Android.
Route::get('/', function () {
    $apk = is_file(public_path('apk/versi.json')) ? json_decode((string) file_get_contents(public_path('apk/versi.json')), true) : null;

    return view('app', ['boot' => [
        'api' => url('/api'),
        'assets' => asset('assets'),
        'googleClientId' => config('services.google.client_ids')[0] ?? '',
        'apk' => is_array($apk) ? ['version' => $apk['version_name'] ?? '', 'url' => asset('apk/'.basename((string) ($apk['url'] ?? '')))] : null,
    ]]);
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
