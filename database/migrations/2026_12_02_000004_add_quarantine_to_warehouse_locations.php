<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('warehouse_locations', function (Blueprint $table) {
            $table->boolean('is_quarantine')->default(false)->after('capacity');
        });

        Schema::table('customer_return_items', function (Blueprint $table) {
            $table->foreignId('warehouse_location_id')
                ->nullable()
                ->after('disposition')
                ->constrained('warehouse_locations')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('customer_return_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('warehouse_location_id');
        });

        Schema::table('warehouse_locations', function (Blueprint $table) {
            $table->dropColumn('is_quarantine');
        });
    }
};
