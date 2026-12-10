<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Single-store schema: this business is one store, not a branch network.
 *
 * Drops the branch layer (tables, columns, indexes) and the inter-branch stock
 * transfer module, flattens branch payment/drawer settings into singletons,
 * and renames the role flag to "full store access".
 *
 * One-way on purpose: there is no branch-enabled state to roll back to.
 */
return new class extends Migration
{
    /**
     * Every public table that carries a branch_id column in the branch-era
     * schema. Kept explicit so the migration fails loudly if the schema drifts.
     */
    private const TABLES_WITH_BRANCH_ID = [
        'activity_logs',
        'budgets',
        'customer_debts',
        'customer_returns',
        'debt_repayments',
        'dock_bookings',
        'drawer_opens',
        'expenses',
        'invoices',
        'new_stock_entries',
        'payment_attempts',
        'payment_to_customers',
        'payment_settings',
        'drawer_settings',
        'payments',
        'pos_sales',
        'pos_sessions',
        'purchase_orders',
        'quotations',
        'sales',
        'stock_adjustment_requests',
        'stock_adjustments',
        'stock_count_sessions',
        'stock_location_allocations',
        'stock_lots',
        'stock_serials',
        'stock_value_snapshots',
        'stocks',
        'supplier_bill_payments',
        'supplier_bills',
        'supplier_delivery_schedules',
        'supplier_returns',
        'users',
        'vehicles',
        'warehouse_docks',
        'warehouse_locations',
        'warehouse_tasks',
        'warranty_claims',
    ];

    public function up(): void
    {
        // ---- settings become singletons -------------------------------------
        Schema::rename('branch_payment_settings', 'payment_settings');
        Schema::rename('branch_drawer_settings', 'drawer_settings');

        Schema::table('roles', function (Blueprint $table) {
            $table->renameColumn('all_branch_access', 'full_store_access');
        });

        Schema::table('payment_attempts', function (Blueprint $table) {
            $table->renameColumn('branch_payment_setting_id', 'payment_setting_id');
        });

        // ---- inter-branch stock transfers leave the product -----------------
        if (Schema::hasColumn('dock_bookings', 'stock_transfer_id')) {
            Schema::table('dock_bookings', function (Blueprint $table) {
                $table->dropForeign(['stock_transfer_id']);
                $table->dropColumn('stock_transfer_id');
            });
        }

        if (Schema::hasColumn('stock_adjustments', 'related_transfer_id')) {
            Schema::table('stock_adjustments', function (Blueprint $table) {
                $table->dropColumn('related_transfer_id');
            });
        }

        DB::statement('DROP TABLE IF EXISTS stock_transfer_pick_lines CASCADE');
        DB::statement('DROP TABLE IF EXISTS stock_transfer_items CASCADE');
        DB::statement('DROP TABLE IF EXISTS stock_transfers CASCADE');

        // ---- drop every branch_id column (indexes go with it) ----------------
        foreach (self::TABLES_WITH_BRANCH_ID as $table) {
            DB::statement("ALTER TABLE {$table} DROP COLUMN IF EXISTS branch_id CASCADE");
        }

        DB::statement('DROP TABLE IF EXISTS branches CASCADE');

        // ---- unique constraints that kept a branch column are rebuilt --------
        Schema::table('stocks', function (Blueprint $table) {
            $table->unique('product_id');
        });

        Schema::table('budgets', function (Blueprint $table) {
            $table->unique('period');
        });

        Schema::table('stock_value_snapshots', function (Blueprint $table) {
            $table->unique('snapshot_date');
        });

        Schema::table('warehouse_locations', function (Blueprint $table) {
            $table->unique('code');
        });

        Schema::table('warehouse_docks', function (Blueprint $table) {
            $table->unique('name');
        });

        Schema::table('payment_settings', function (Blueprint $table) {
            $table->unique(['provider', 'type', 'business_number'], 'payment_settings_config_unique');
        });
    }

    public function down(): void
    {
        // Deliberately irreversible: single-store is the only supported shape.
    }
};
