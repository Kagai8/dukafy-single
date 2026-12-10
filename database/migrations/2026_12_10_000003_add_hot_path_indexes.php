<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Composite indexes for the list screens and reports that filter by branch,
 * date or status. Raw SQL with IF NOT EXISTS so a partially applied run can be
 * replayed safely (CREATE INDEX CONCURRENTLY is not usable in a migration
 * transaction).
 */
return new class extends Migration
{
    private const INDEXES = [
        ['idx_payments_branch_date', 'payments', '(branch_id, payment_date)'],
        ['idx_payments_branch_status', 'payments', '(branch_id, status)'],
        ['idx_invoices_branch_date', 'invoices', '(branch_id, invoice_date)'],
        ['idx_invoices_branch_status', 'invoices', '(branch_id, status)'],
        ['idx_pos_sales_branch_created', 'pos_sales', '(branch_id, created_at)'],
        ['idx_pos_sales_branch_status', 'pos_sales', '(branch_id, status)'],
        ['idx_sales_branch_created', 'sales', '(branch_id, created_at)'],
        ['idx_sales_branch_status', 'sales', '(branch_id, status)'],
        ['idx_customer_debts_branch_status', 'customer_debts', '(branch_id, status)'],
        ['idx_payment_to_customers_branch_date', 'payment_to_customers', '(branch_id, payment_date)'],
        ['idx_stock_transfers_source_status', 'stock_transfers', '(source_branch_id, status)'],
        ['idx_stock_transfers_dest_status', 'stock_transfers', '(destination_branch_id, status)'],
        ['idx_customers_number', 'customers', '(number)'],
    ];

    public function up(): void
    {
        foreach (self::INDEXES as [$name, $table, $columns]) {
            DB::statement("CREATE INDEX IF NOT EXISTS {$name} ON {$table} {$columns}");
        }
    }

    public function down(): void
    {
        foreach (array_reverse(self::INDEXES) as [$name]) {
            DB::statement("DROP INDEX IF EXISTS {$name}");
        }
    }
};
