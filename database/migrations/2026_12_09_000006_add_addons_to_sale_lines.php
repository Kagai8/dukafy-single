<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Snapshot the extras a guest actually chose on a sold line (extra cheese,
 * extra shot) so receipts, profit and customer returns can replay them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pos_sale_items', function (Blueprint $table) {
            $table->json('addons')->nullable()->after('tax_amount');
        });

        Schema::table('sale_items', function (Blueprint $table) {
            $table->json('addons')->nullable()->after('tax_amount');
        });
    }

    public function down(): void
    {
        Schema::table('sale_items', function (Blueprint $table) {
            $table->dropColumn('addons');
        });

        Schema::table('pos_sale_items', function (Blueprint $table) {
            $table->dropColumn('addons');
        });
    }
};
