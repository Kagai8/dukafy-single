<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vehicles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 120);
            $table->string('plate_number', 30)->unique();
            $table->string('type', 20)->default('truck');
            $table->unsignedInteger('capacity_units')->nullable();
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['branch_id', 'is_active']);
        });

        Schema::create('drivers', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('phone', 30)->nullable();
            $table->string('license_number', 50)->nullable();
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('vehicle_assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vehicle_id')->constrained()->cascadeOnDelete();
            $table->foreignId('driver_id')->constrained()->cascadeOnDelete();
            $table->date('assignment_date');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['vehicle_id', 'assignment_date']);
            $table->index(['driver_id', 'assignment_date']);
        });

        Schema::create('vehicle_fuel_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vehicle_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('entry_type', 20);
            $table->date('entry_date');
            $table->decimal('amount', 12, 2);
            $table->decimal('litres', 10, 2)->nullable();
            $table->unsignedInteger('odometer')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['vehicle_id', 'entry_date']);
            $table->index(['vehicle_id', 'entry_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vehicle_fuel_entries');
        Schema::dropIfExists('vehicle_assignments');
        Schema::dropIfExists('drivers');
        Schema::dropIfExists('vehicles');
    }
};
