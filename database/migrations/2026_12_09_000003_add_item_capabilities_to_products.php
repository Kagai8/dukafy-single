<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Item capabilities: services, warranty, serials, batches and recipes (BOM).
 *
 * Behaviour is driven by these flags, not by categories. Categories stay a
 * grouping tool. A product is a physical good by default so every existing
 * row keeps its current behaviour untouched.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('item_type', 16)->default('goods');
            $table->decimal('service_cost', 14, 2)->nullable();
            $table->unsignedSmallInteger('warranty_months')->nullable();
            $table->boolean('tracks_serial')->default(false);
            $table->boolean('tracks_batch')->default(false);
            $table->boolean('has_bom')->default(false);
            $table->index('item_type');
        });

        Schema::create('product_components', function (Blueprint $table) {
            $table->id();
            $table->foreignId('parent_product_id')->constrained('products')->cascadeOnDelete();
            $table->foreignId('component_product_id')->constrained('products')->restrictOnDelete();
            $table->decimal('quantity', 14, 3);
            $table->timestamps();

            $table->unique(['parent_product_id', 'component_product_id'], 'product_components_unique');
        });

        Schema::table('stock_lots', function (Blueprint $table) {
            $table->string('batch_no', 80)->nullable();
            $table->date('expiry_date')->nullable();
            $table->index(['branch_id', 'product_id', 'expiry_date'], 'stock_lots_expiry_index');
        });

        Schema::create('stock_serials', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->string('serial_no', 120);
            $table->string('status', 16)->default('in_stock'); // in_stock | sold | returned
            $table->string('source_type')->nullable();
            $table->unsignedBigInteger('source_id')->nullable();
            $table->timestamp('sold_at')->nullable();
            $table->timestamps();

            $table->unique(['product_id', 'serial_no']);
            $table->index(['branch_id', 'product_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_serials');
        Schema::table('stock_lots', function (Blueprint $table) {
            $table->dropIndex('stock_lots_expiry_index');
            $table->dropColumn(['batch_no', 'expiry_date']);
        });
        Schema::dropIfExists('product_components');
        Schema::table('products', function (Blueprint $table) {
            $table->dropIndex(['item_type']);
            $table->dropColumn([
                'item_type', 'service_cost', 'warranty_months',
                'tracks_serial', 'tracks_batch', 'has_bom',
            ]);
        });
    }
};
