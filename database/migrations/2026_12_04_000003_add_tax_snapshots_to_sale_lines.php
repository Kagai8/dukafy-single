<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Snapshot the tax split on every sale line, and the tax total on the
     * sales ledger. Documents read these snapshots so later price or rate
     * changes never rewrite history.
     */
    public function up(): void
    {
        foreach (['invoice_items', 'quotation_items', 'pos_sale_items', 'sale_items'] as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->string('tax_class', 32)->nullable();
                $blueprint->decimal('tax_rate', 6, 4)->default(0);
                $blueprint->decimal('tax_amount', 15, 2)->default(0);
            });
        }

        Schema::table('sales', function (Blueprint $blueprint) {
            $blueprint->decimal('tax_amount', 15, 2)->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('sales', function (Blueprint $blueprint) {
            $blueprint->dropColumn('tax_amount');
        });

        foreach (['invoice_items', 'quotation_items', 'pos_sale_items', 'sale_items'] as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->dropColumn(['tax_class', 'tax_rate', 'tax_amount']);
            });
        }
    }
};
