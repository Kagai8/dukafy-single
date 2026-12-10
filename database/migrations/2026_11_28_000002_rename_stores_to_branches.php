<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES_WITH_STORE_ID = [
        'debt_repayments',
        'invoices',
        'new_stock_entries',
        'payment_to_customers',
        'payments',
        'pos_sales',
        'pos_sessions',
        'purchase_orders',
        'quotations',
        'sales',
        'stock_adjustment_requests',
        'stock_adjustments',
        'stocks',
        'users',
    ];

    private const PERMISSION_NAMES = [
        'view-all-stores-analytics' => 'view-all-branches-analytics',
        'access-stores' => 'access-branches',
        'create-store' => 'create-branch',
        'view-store' => 'view-branch',
        'edit-store' => 'edit-branch',
        'delete-store' => 'delete-branch',
        'export-excel-store' => 'export-excel-branch',
        'export-pdf-store' => 'export-pdf-branch',
        'import-store' => 'import-branch',
        'download-template-store' => 'download-template-branch',
    ];

    public function up(): void
    {
        Schema::rename('stores', 'branches');
        Schema::rename('store_payment_settings', 'branch_payment_settings');

        DB::statement("update branches set code = 'BR-' || substr(code, 5) where code like 'STR-%'");

        foreach (self::TABLES_WITH_STORE_ID as $table) {
            Schema::table($table, fn (Blueprint $table) => $table->renameColumn('store_id', 'branch_id'));
        }

        Schema::table('branch_payment_settings', fn (Blueprint $table) => $table->renameColumn('store_id', 'branch_id'));

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->renameColumn('source_store_id', 'source_branch_id');
            $table->renameColumn('destination_store_id', 'destination_branch_id');
        });

        Schema::table('roles', fn (Blueprint $table) => $table->renameColumn('all_store_access', 'all_branch_access'));

        foreach (self::PERMISSION_NAMES as $from => $to) {
            DB::table('permissions')->where('name', $from)->update(['name' => $to]);
        }

        DB::table('permissions')->where('module', 'stores')->update(['module' => 'branches']);
        DB::table('permissions')->where('module', 'store-payment-settings')->update(['module' => 'branch-payment-settings']);

        DB::statement(<<<'SQL'
            update permissions set
                label = replace(replace(replace(replace(label, 'Stores', 'Branches'), 'stores', 'branches'), 'Store', 'Branch'), 'store', 'branch'),
                description = replace(replace(replace(replace(description, 'Stores', 'Branches'), 'stores', 'branches'), 'Store', 'Branch'), 'store', 'branch')
            where label ~* 'store' or description ~* 'store'
        SQL);
    }

    public function down(): void
    {
        DB::statement(<<<'SQL'
            update permissions set
                label = replace(replace(replace(replace(label, 'Branches', 'Stores'), 'branches', 'stores'), 'Branch', 'Store'), 'branch', 'store'),
                description = replace(replace(replace(replace(description, 'Branches', 'Stores'), 'branches', 'stores'), 'Branch', 'Store'), 'branch', 'store')
            where label ~* 'branch' or description ~* 'branch'
        SQL);

        DB::table('permissions')->where('module', 'branches')->update(['module' => 'stores']);
        DB::table('permissions')->where('module', 'branch-payment-settings')->update(['module' => 'store-payment-settings']);

        foreach (self::PERMISSION_NAMES as $from => $to) {
            DB::table('permissions')->where('name', $to)->update(['name' => $from]);
        }

        Schema::table('roles', fn (Blueprint $table) => $table->renameColumn('all_branch_access', 'all_store_access'));

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->renameColumn('source_branch_id', 'source_store_id');
            $table->renameColumn('destination_branch_id', 'destination_store_id');
        });

        Schema::table('branch_payment_settings', fn (Blueprint $table) => $table->renameColumn('branch_id', 'store_id'));

        foreach (self::TABLES_WITH_STORE_ID as $table) {
            Schema::table($table, fn (Blueprint $table) => $table->renameColumn('branch_id', 'store_id'));
        }

        Schema::rename('branch_payment_settings', 'store_payment_settings');
        Schema::rename('branches', 'stores');

        DB::statement("update stores set code = 'STR-' || substr(code, 4) where code like 'BR-%'");
    }
};
