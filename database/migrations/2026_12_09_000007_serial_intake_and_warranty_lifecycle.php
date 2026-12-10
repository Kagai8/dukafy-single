<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Serialised units become first-class stock: registered at intake, validated
 * at checkout, returned with the sale, and covered by a warranty that is
 * snapshotted at the moment of sale instead of being recalculated later.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('warranty_type', 20)->default('none');
        });

        Schema::table('stock_serials', function (Blueprint $table) {
            // An IMEI identifies one physical unit across the whole business.
            $table->dropUnique(['product_id', 'serial_no']);
            $table->unique('serial_no');

            $table->string('warranty_type', 20)->default('none');
            $table->unsignedSmallInteger('warranty_months')->nullable();
            $table->timestamp('warranty_expires_at')->nullable();
            $table->unsignedInteger('claimed_count')->default(0);
            $table->foreignId('pos_sale_item_id')->nullable()->constrained('pos_sale_items')->nullOnDelete();
            $table->foreignId('last_customer_return_id')->nullable()->constrained('customer_returns')->nullOnDelete();
            $table->index(['product_id', 'status']);
        });

        Schema::table('pos_sale_items', function (Blueprint $table) {
            $table->json('serials')->nullable();
            $table->string('warranty_type', 20)->nullable();
            $table->unsignedSmallInteger('warranty_months')->nullable();
            $table->timestamp('warranty_expires_at')->nullable();
        });

        Schema::table('sale_items', function (Blueprint $table) {
            $table->json('serials')->nullable();
            $table->string('warranty_type', 20)->nullable();
            $table->unsignedSmallInteger('warranty_months')->nullable();
            $table->timestamp('warranty_expires_at')->nullable();
        });

        Schema::table('customer_return_items', function (Blueprint $table) {
            $table->json('serials')->nullable();
        });

        Schema::create('warranty_claims', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->restrictOnDelete();
            $table->foreignId('customer_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('product_id')->constrained()->restrictOnDelete();
            $table->foreignId('stock_serial_id')->constrained('stock_serials')->cascadeOnDelete();
            $table->foreignId('replacement_serial_id')->nullable()->constrained('stock_serials')->nullOnDelete();
            $table->foreignId('pos_sale_id')->nullable()->constrained('pos_sales')->nullOnDelete();
            $table->foreignId('sale_id')->nullable()->constrained('sales')->nullOnDelete();
            $table->foreignId('opened_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('claim_number', 40)->unique();
            $table->string('type', 20);
            $table->string('status', 20)->default('open');
            $table->timestamp('opened_at');
            $table->timestamp('closed_at')->nullable();
            $table->timestamp('warranty_expires_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['stock_serial_id', 'status']);
            $table->index(['branch_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('warranty_claims');

        Schema::table('customer_return_items', function (Blueprint $table) {
            $table->dropColumn('serials');
        });

        Schema::table('sale_items', function (Blueprint $table) {
            $table->dropColumn(['serials', 'warranty_type', 'warranty_months', 'warranty_expires_at']);
        });

        Schema::table('pos_sale_items', function (Blueprint $table) {
            $table->dropColumn(['serials', 'warranty_type', 'warranty_months', 'warranty_expires_at']);
        });

        Schema::table('stock_serials', function (Blueprint $table) {
            $table->dropIndex(['product_id', 'status']);
            $table->dropConstrainedForeignId('last_customer_return_id');
            $table->dropConstrainedForeignId('pos_sale_item_id');
            $table->dropColumn(['warranty_type', 'warranty_months', 'warranty_expires_at', 'claimed_count']);
            $table->dropUnique(['serial_no']);
            $table->unique(['product_id', 'serial_no']);
        });

        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn('warranty_type');
        });
    }
};
