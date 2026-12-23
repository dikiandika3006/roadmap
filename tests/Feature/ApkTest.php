<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

class ApkTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir().'/roadmap-apk-'.uniqid();
        config(['roadmap.apk_dir' => $this->dir, 'roadmap.admins' => ['admin@example.com']]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dir);
        parent::tearDown();
    }

    private function token(string $email): string
    {
        return $this->postJson('/api/register', [
            'name' => 'X', 'username' => strstr($email, '@', true), 'email' => $email,
            'password' => 'rahasia123', 'password_confirmation' => 'rahasia123',
        ])->assertCreated()->json('token');
    }

    private function apk(string $name = 'Roadmap.apk'): UploadedFile
    {
        $tmp = tempnam(sys_get_temp_dir(), 'apk');
        copy(base_path('tests/fixtures/v4.apk'), $tmp);

        return new UploadedFile($tmp, $name, 'application/vnd.android.package-archive', null, true);
    }

    public function test_admin_uploads_apk_and_it_is_served(): void
    {
        $this->get('/unduh')->assertOk()->assertSee('APK belum tersedia');
        $this->get('/apk/versi.json')->assertNotFound();

        $t = $this->token('admin@example.com');
        $this->withToken($t)->post('/api/apk', ['apk' => $this->apk(), 'notes' => 'Perbaikan'], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('apk.version', '1.2.1')->assertJsonPath('apk.code', 4);

        $this->getJson('/apk/versi.json')->assertOk()->assertJsonPath('version_code', 4)
            ->assertJsonPath('url', 'Roadmap-1.2.1.apk')->assertJsonPath('notes', 'Perbaikan');
        $this->get('/apk/Roadmap-1.2.1.apk')->assertOk()->assertHeader('Content-Type', 'application/vnd.android.package-archive');
        $this->get('/unduh')->assertOk()->assertSee('Unduh APK versi 1.2.1');
        $this->get('/unduh/apk')->assertRedirectContains('/apk/Roadmap-1.2.1.apk');

        // versi yang sama atau lebih lama ditolak
        $this->withToken($t)->post('/api/apk', ['apk' => $this->apk()], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('apk');
    }

    public function test_only_admin_can_upload(): void
    {
        $this->withToken($this->token('biasa@example.com'))
            ->post('/api/apk', ['apk' => $this->apk()], ['Accept' => 'application/json'])->assertForbidden();
    }

    public function test_only_real_apk(): void
    {
        $t = $this->token('admin@example.com');
        $this->withToken($t)->post('/api/apk', ['apk' => UploadedFile::fake()->create('foto.jpg', 10)], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->withToken($t)->post('/api/apk', ['apk' => UploadedFile::fake()->create('rusak.apk', 10)], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->get('/apk/../.env')->assertNotFound();
    }
}
