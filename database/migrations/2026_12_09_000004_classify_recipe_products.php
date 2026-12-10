<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Recipes used to be goods rows with has_bom on. Give them their own
     * item type so the Products, Services and Recipes catalogues can be
     * listed separately.
     */
    public function up(): void
    {
        DB::table('products')
            ->where('has_bom', true)
            ->where('item_type', '!=', 'service')
            ->update(['item_type' => 'recipe']);
    }

    public function down(): void
    {
        DB::table('products')
            ->where('item_type', 'recipe')
            ->update(['item_type' => 'goods']);
    }
};
