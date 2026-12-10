<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Shops sell stock, so they can also take direct supplier deliveries.
     * Transfers remain available for shops supplied by a warehouse.
     */
    public function up(): void
    {
        DB::statement('ALTER TABLE branches ALTER COLUMN receives_supplier_deliveries SET DEFAULT true');
        DB::table('branches')
            ->where('type', 'retail')
            ->where('receives_supplier_deliveries', false)
            ->update(['receives_supplier_deliveries' => true]);
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE branches ALTER COLUMN receives_supplier_deliveries SET DEFAULT false');
    }
};
