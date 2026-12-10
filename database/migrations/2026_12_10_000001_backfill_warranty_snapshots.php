<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Sales recorded before the warranty snapshot existed have no frozen cover,
 * so the warranty registry would drop them. Rebuild the snapshot once from
 * the product policy and the sale date; afterwards history stays frozen.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        DB::statement(<<<'SQL'
            UPDATE sale_items
            SET warranty_type = CASE
                    WHEN products.warranty_type IS NULL OR products.warranty_type = 'none' THEN 'store'
                    ELSE products.warranty_type
                END,
                warranty_months = products.warranty_months,
                warranty_expires_at = sales.created_at + make_interval(months => products.warranty_months)
            FROM sales, products
            WHERE sales.id = sale_items.sale_id
              AND products.id = sale_items.product_id
              AND sale_items.warranty_expires_at IS NULL
              AND products.warranty_months IS NOT NULL
              AND products.warranty_months > 0
        SQL);

        DB::statement(<<<'SQL'
            UPDATE pos_sale_items
            SET warranty_type = CASE
                    WHEN products.warranty_type IS NULL OR products.warranty_type = 'none' THEN 'store'
                    ELSE products.warranty_type
                END,
                warranty_months = products.warranty_months,
                warranty_expires_at = pos_sales.created_at + make_interval(months => products.warranty_months)
            FROM pos_sales, products
            WHERE pos_sales.id = pos_sale_items.pos_sale_id
              AND products.id = pos_sale_items.product_id
              AND pos_sale_items.warranty_expires_at IS NULL
              AND products.warranty_months IS NOT NULL
              AND products.warranty_months > 0
        SQL);
    }

    public function down(): void
    {
        // Data backfill only; clearing it would erase genuine sale snapshots.
    }
};
