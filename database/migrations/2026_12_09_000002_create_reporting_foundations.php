<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Cost snapshot on every sale line. Without it the P&L silently
        //    rewrites history whenever a product's buying price changes.
        if (! Schema::hasColumn('sale_items', 'unit_cost')) {
            Schema::table('sale_items', function (Blueprint $table) {
                $table->decimal('unit_cost', 15, 2)->nullable()->after('unit_price');
            });

            DB::statement('
                UPDATE sale_items
                SET unit_cost = products.buying_price
                FROM products
                WHERE products.id = sale_items.product_id
                  AND sale_items.unit_cost IS NULL
            ');
        }

        // 2. Month-end inventory value snapshots power turnover and valuation trends.
        Schema::create('stock_value_snapshots', function (Blueprint $table) {
            $table->id();
            $table->date('snapshot_date');
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->decimal('total_quantity', 14, 3)->default(0);
            $table->decimal('total_value', 15, 2)->default(0);
            $table->timestamps();

            $table->unique(['snapshot_date', 'branch_id']);
        });

        // 3. Supplier bills and payments give the business a real AP ledger.
        Schema::create('supplier_bills', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignId('supplier_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('reference', 60);
            $table->date('bill_date');
            $table->date('due_date')->nullable();
            $table->decimal('amount', 15, 2);
            $table->decimal('paid_amount', 15, 2)->default(0);
            $table->string('status', 12)->default('unpaid');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['branch_id', 'bill_date']);
            $table->index(['supplier_id', 'status']);
            $table->index('due_date');
        });

        Schema::create('supplier_bill_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('supplier_bill_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('amount', 15, 2);
            $table->date('paid_on');
            $table->string('method', 20)->default('bank_transfer');
            $table->string('reference', 80)->nullable();
            $table->timestamps();

            $table->index(['branch_id', 'paid_on']);
        });

        // 4. Budgets: one revenue target per branch/period plus category lines.
        Schema::create('budgets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->string('period', 7); // YYYY-MM
            $table->decimal('revenue_target', 15, 2)->default(0);
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['branch_id', 'period']);
        });

        Schema::create('budget_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('budget_id')->constrained()->cascadeOnDelete();
            $table->foreignId('expense_category_id')->nullable()->constrained()->nullOnDelete();
            $table->string('label', 80);
            $table->decimal('amount', 15, 2)->default(0);
            $table->timestamps();

            $table->unique(['budget_id', 'label']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('budget_lines');
        Schema::dropIfExists('budgets');
        Schema::dropIfExists('supplier_bill_payments');
        Schema::dropIfExists('supplier_bills');
        Schema::dropIfExists('stock_value_snapshots');

        if (Schema::hasColumn('sale_items', 'unit_cost')) {
            Schema::table('sale_items', function (Blueprint $table) {
                $table->dropColumn('unit_cost');
            });
        }
    }
};
