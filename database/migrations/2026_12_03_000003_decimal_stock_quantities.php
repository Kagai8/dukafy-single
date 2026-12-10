<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Stock is measured in decimal(14,3) so weighed goods (0.750 kg) and counted
 * goods share one ledger. Whole-number business rules now live in
 * App\Support\Quantity, keyed to the product's unit, not in the column type.
 */
return new class extends Migration
{
    /**
     * @return array<string, array<int, string>>
     */
    private function columns(): array
    {
        return [
            'stocks' => ['current_stock', 'opening_stock', 'reorder_level', 'reorder_quantity'],
            'stock_lots' => ['quantity_received', 'quantity_remaining'],
            'stock_location_allocations' => ['quantity'],
            'stock_transfer_items' => ['quantity'],
            'new_stock_entries' => ['quantity_received', 'quantity_transferred'],
            'purchase_order_items' => ['quantity_ordered', 'quantity_received'],
            'purchase_order_receipt_items' => ['quantity_good', 'quantity_damaged', 'quantity_missing'],
            'quotation_items' => ['quantity'],
            'invoice_items' => ['quantity'],
            'sale_items' => ['quantity'],
            'pos_sale_items' => ['quantity'],
            'customer_return_items' => ['quantity'],
            'supplier_return_items' => ['quantity'],
            'stock_count_lines' => ['system_qty'],
            'supplier_delivery_schedule_items' => ['quantity'],
            'stock_adjustments' => ['new_stock', 'old_stock', 'quantity'],
            'stock_adjustment_requests' => ['quantity'],
        ];
    }

    public function up(): void
    {
        foreach ($this->columns() as $table => $columns) {
            Schema::table($table, function (Blueprint $table) use ($columns) {
                foreach ($columns as $column) {
                    $table->decimal($column, 14, 3)->default(0)->change();
                }
            });
        }

        Schema::table('stock_count_lines', function (Blueprint $table) {
            $table->decimal('counted_qty', 14, 3)->nullable()->change();
        });

        Schema::table('stock_transfer_pick_lines', function (Blueprint $table) {
            $table->decimal('quantity', 14, 3)->default(0)->change();
            $table->decimal('picked_quantity', 14, 3)->nullable()->change();
        });

        Schema::table('warehouse_tasks', function (Blueprint $table) {
            $table->decimal('quantity', 14, 3)->nullable()->change();
        });
    }

    public function down(): void
    {
        // Values are rounded back to whole numbers on the way down.
        foreach ($this->columns() as $table => $columns) {
            Schema::table($table, function (Blueprint $table) use ($columns) {
                foreach ($columns as $column) {
                    $table->integer($column)->default(0)->change();
                }
            });
        }

        Schema::table('stock_count_lines', function (Blueprint $table) {
            $table->integer('counted_qty')->nullable()->change();
        });

        Schema::table('stock_transfer_pick_lines', function (Blueprint $table) {
            $table->integer('quantity')->default(0)->change();
            $table->integer('picked_quantity')->nullable()->change();
        });

        Schema::table('warehouse_tasks', function (Blueprint $table) {
            $table->integer('quantity')->nullable()->change();
        });
    }
};
