<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Promote stock_adjustments into the inventory ledger by recording what kind
     * of movement produced each row and which document it came from.
     */
    public function up(): void
    {
        Schema::table('stock_adjustments', function (Blueprint $table) {
            $table->string('movement_type', 40)->default('adjustment');
            $table->string('source_type', 120)->nullable();
            $table->unsignedBigInteger('source_id')->nullable();

            $table->index('movement_type');
            $table->index(['branch_id', 'product_id', 'created_at']);
            $table->index(['source_type', 'source_id']);
        });

        // Recover the movement type of rows written before the column existed.
        $legacy = [
            'sale' => 'Invoice Posted:%',
            'sale_void' => 'Invoice Voided:%',
            'refund' => 'Refunded:%',
            'pos_sale' => 'POS Sale:%',
            'pos_resume' => 'Resumed POS Sale:%',
            'transfer_out' => 'Stock Transfer OUT%',
            'transfer_in' => 'Stock Transfer IN%',
            'purchase_receipt' => 'PO Receive%',
            'direct_goods_in' => 'Initial receipt posting%',
            'adjustment_request' => 'Approved Request ID%',
        ];

        foreach ($legacy as $movement => $pattern) {
            DB::table('stock_adjustments')
                ->where('notes', 'like', $pattern)
                ->update(['movement_type' => $movement]);
        }
    }

    public function down(): void
    {
        Schema::table('stock_adjustments', function (Blueprint $table) {
            $table->dropIndex(['movement_type']);
            $table->dropIndex(['branch_id', 'product_id', 'created_at']);
            $table->dropIndex(['source_type', 'source_id']);
            $table->dropColumn(['movement_type', 'source_type', 'source_id']);
        });
    }
};
