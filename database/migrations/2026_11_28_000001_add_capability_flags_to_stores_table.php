<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->boolean('receives_supplier_deliveries')->default(false)->after('type');
            $table->boolean('sells_to_customers')->default(true)->after('receives_supplier_deliveries');
        });

        // Existing warehouses receive supplier deliveries and do not sell;
        // existing retail outlets sell and only receive when transferred stock.
        DB::table('stores')->where('type', 'warehouse')->update([
            'receives_supplier_deliveries' => true,
            'sells_to_customers' => false,
        ]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->dropColumn(['receives_supplier_deliveries', 'sells_to_customers']);
        });
    }
};
