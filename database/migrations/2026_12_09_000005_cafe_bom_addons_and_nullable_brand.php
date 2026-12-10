<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Cafe / Restaurant catalogue support.
 *
 * A dish does not belong to a brand, so brand_id must accept null. BOM lines
 * can also be add-ons (extra cheese, extra shot): they carry their own menu
 * surcharge and are only consumed when a ticket actually selects them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->unsignedBigInteger('brand_id')->nullable()->change();
        });

        Schema::table('product_components', function (Blueprint $table) {
            $table->boolean('is_addon')->default(false)->after('quantity');
            $table->decimal('addon_price', 14, 2)->nullable()->after('is_addon');
        });
    }

    public function down(): void
    {
        Schema::table('product_components', function (Blueprint $table) {
            $table->dropColumn(['is_addon', 'addon_price']);
        });

        Schema::table('products', function (Blueprint $table) {
            $table->unsignedBigInteger('brand_id')->nullable(false)->change();
        });
    }
};
