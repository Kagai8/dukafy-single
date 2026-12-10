<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Documents must keep the product name and SKU they were issued with. Without
 * these columns a rename silently rewrites old invoices, receipts and reports.
 * Existing rows are backfilled from the current catalogue.
 */
return new class extends Migration
{
    private const TABLES = ['invoice_items', 'sale_items', 'pos_sale_items', 'quotation_items'];

    public function up(): void
    {
        foreach (self::TABLES as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->string('product_name', 255)->nullable()->after('product_id');
                $blueprint->string('product_sku', 100)->nullable()->after('product_name');
            });

            DB::statement("
                UPDATE {$table} AS line
                SET product_name = product.name,
                    product_sku = product.sku
                FROM products AS product
                WHERE product.id = line.product_id
                  AND line.product_name IS NULL
            ");
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->dropColumn(['product_name', 'product_sku']);
            });
        }
    }
};
