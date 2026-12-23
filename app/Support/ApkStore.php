<?php

namespace App\Support;

use Illuminate\Http\UploadedFile;
use RuntimeException;

/**
 * APK yang diunggah lewat website disimpan di storage/app/apk (tidak ikut Git),
 * dilayani di /apk/versi.json dan /apk/Roadmap-x.y.z.apk.
 */
class ApkStore
{
    public const PACKAGE = 'com.agnia.roadmap';

    public static function dir(): string
    {
        return config('roadmap.apk_dir') ?: storage_path('app/apk');
    }

    /** Isi versi.json saat ini, atau null bila belum ada APK. */
    public static function current(): ?array
    {
        $json = is_file(self::dir().'/versi.json') ? json_decode((string) file_get_contents(self::dir().'/versi.json'), true) : null;
        if (! is_array($json) || ! is_file(self::path((string) ($json['url'] ?? '')))) {
            return null;
        }

        return $json;
    }

    /** Lokasi file APK dari namanya (tanpa folder). */
    public static function path(string $file): string
    {
        return self::dir().'/'.basename($file);
    }

    /** Ringkasan untuk halaman web. */
    public static function summary(): ?array
    {
        $v = self::current();

        return $v ? [
            'version' => (string) $v['version_name'],
            'code' => (int) $v['version_code'],
            'url' => url('/apk/'.$v['url']),
            'size' => round(((int) $v['size']) / 1048576, 1),
            'notes' => (string) ($v['notes'] ?? ''),
            'uploaded_at' => $v['uploaded_at'] ?? null,
        ] : null;
    }

    public static function publish(UploadedFile $file, string $notes, bool $mandatory): array
    {
        $info = ApkInfo::read($file->getRealPath());
        if ($info['package'] !== '' && $info['package'] !== self::PACKAGE) {
            throw new RuntimeException("Ini bukan APK Roadmap ({$info['package']}).");
        }
        $now = self::current();
        if ($now && $info['version_code'] <= (int) $now['version_code']) {
            throw new RuntimeException("Versi APK ({$info['version_name']}, kode {$info['version_code']}) harus lebih baru dari yang sekarang ({$now['version_name']}, kode {$now['version_code']}). Naikkan versionCode di app/build.gradle.kts lalu build ulang.");
        }

        $name = 'Roadmap-'.preg_replace('/[^0-9A-Za-z._-]/', '', $info['version_name'] ?: (string) $info['version_code']).'.apk';
        if (! is_dir(self::dir())) {
            mkdir(self::dir(), 0755, true);
        }
        $file->move(self::dir(), $name);
        $path = self::path($name);

        $json = [
            'version_code' => $info['version_code'],
            'version_name' => $info['version_name'],
            'url' => $name,
            'size' => filesize($path),
            'sha256' => hash_file('sha256', $path),
            'notes' => $notes,
            'mandatory' => $mandatory,
            'uploaded_at' => now()->toIso8601String(),
        ];
        file_put_contents(self::dir().'/versi.json', json_encode($json, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

        // Simpan hanya APK terbaru.
        foreach (glob(self::dir().'/*.apk') ?: [] as $old) {
            if (basename($old) !== $name) {
                @unlink($old);
            }
        }

        return $json;
    }
}
