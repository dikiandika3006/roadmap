<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// SQL setara untuk phpMyAdmin: deploy/schema.sql
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('username', 30)->unique();
            $table->string('email')->unique();
            $table->string('google_id', 64)->nullable()->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->unsignedBigInteger('sync_seq')->default(0);
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('password_reset_tokens', function (Blueprint $table) {
            $table->string('email')->primary();
            $table->string('token');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('personal_access_tokens', function (Blueprint $table) {
            $table->id();
            $table->morphs('tokenable');
            $table->text('name');
            $table->string('token', 64)->unique();
            $table->text('abilities')->nullable();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('expires_at')->nullable()->index();
            $table->timestamps();
        });

        // Batas percobaan login (throttle) memakai cache database.
        Schema::create('cache', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->bigInteger('expiration')->index();
        });

        Schema::create('cache_locks', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->string('owner');
            $table->bigInteger('expiration')->index();
        });

        // Data rencana per pengguna, sinkron offline-first dengan aplikasi Android dan web.
        Schema::create('sync_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('entity', 30);                    // rm_config, rm_entry, rm_balance
            $table->string('record_id', 64);                 // id dari aplikasi
            $table->json('data');
            $table->unsignedBigInteger('client_updated_at'); // epoch ms dari perangkat (last-write-wins)
            $table->unsignedBigInteger('deleted_at')->nullable();
            $table->unsignedBigInteger('seq');               // urutan perubahan per pengguna, untuk pull
            $table->timestamps();
            $table->unique(['user_id', 'entity', 'record_id']);
            $table->index(['user_id', 'seq']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sync_records');
        Schema::dropIfExists('cache_locks');
        Schema::dropIfExists('cache');
        Schema::dropIfExists('personal_access_tokens');
        Schema::dropIfExists('password_reset_tokens');
        Schema::dropIfExists('users');
    }
};
