<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vehicle_fuel_entries', function (Blueprint $table) {
            $table->string('paid_via', 20)->nullable()->after('entry_type');
            $table->string('receipt_number', 60)->nullable()->after('odometer');
        });

        DB::table('vehicle_fuel_entries')
            ->where('entry_type', 'purchase')
            ->update(['entry_type' => 'start_amount']);

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->foreignId('driver_id')->nullable()->after('assigned_to_user_id')
                ->constrained('drivers')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->dropConstrainedForeignId('driver_id');
        });

        DB::table('vehicle_fuel_entries')
            ->where('entry_type', 'start_amount')
            ->update(['entry_type' => 'purchase']);

        Schema::table('vehicle_fuel_entries', function (Blueprint $table) {
            $table->dropColumn(['paid_via', 'receipt_number']);
        });
    }
};
