<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Ingredients and resources are ordinary products with ordinary stock, but the
 * cafe screen needs to tell them apart from menu dishes and retail goods.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->boolean('is_ingredient')->default(false);
        });

        // Everything already used in a bill of materials is an ingredient.
        DB::table('products')
            ->where('item_type', 'goods')
            ->whereIn('id', DB::table('product_components')->select('component_product_id'))
            ->update(['is_ingredient' => true]);
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn('is_ingredient');
        });
    }
};
