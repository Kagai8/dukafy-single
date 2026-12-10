<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branch_drawer_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->unique()->constrained()->cascadeOnDelete();
            $table->boolean('enabled')->default(false);
            $table->string('trigger', 10)->default('all');
            $table->string('bridge_url', 255)->default('http://127.0.0.1:17890');
            $table->string('transport', 12)->default('simulator');
            $table->string('device', 120)->nullable();
            $table->unsignedInteger('baud')->default(9600);
            $table->text('secret');
            $table->timestamp('last_tested_at')->nullable();
            $table->string('last_test_status', 10)->nullable();
            $table->timestamps();
        });

        Schema::create('drawer_opens', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('pos_sale_id')->nullable()->constrained()->nullOnDelete();
            $table->string('receipt_number', 40)->nullable();
            $table->string('trigger', 10)->default('all');
            $table->string('result', 10)->default('issued');
            $table->string('detail', 255)->nullable();
            $table->timestamp('issued_at');
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['branch_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('drawer_opens');
        Schema::dropIfExists('branch_drawer_settings');
    }
};
