<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\ApkStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/** Upload APK baru dari website (khusus admin, lihat ADMIN_EMAILS di .env). */
class ApkController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403, 'Hanya admin yang bisa mengunggah APK.');
        $data = $request->validate([
            'apk' => ['required', 'file', 'max:204800'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'mandatory' => ['nullable', 'boolean'],
        ], [
            'apk.required' => 'Pilih file APK dulu.',
            'apk.max' => 'File APK maksimal 200 MB.',
            'apk.uploaded' => 'Upload gagal. File mungkin melebihi batas upload server.',
        ]);
        if (strtolower($request->file('apk')->getClientOriginalExtension()) !== 'apk') {
            throw ValidationException::withMessages(['apk' => 'File harus berakhiran .apk.']);
        }

        try {
            ApkStore::publish($request->file('apk'), trim((string) ($data['notes'] ?? '')), (bool) ($data['mandatory'] ?? false));
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['apk' => $e->getMessage()]);
        }

        return response()->json(['apk' => ApkStore::summary()], 201);
    }
}
