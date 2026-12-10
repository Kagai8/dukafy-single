<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('discounts', function (Blueprint $table) {
            $table->id();
            $table->string('label');
            $table->string('type')->default('percent'); // percent | amount
            $table->decimal('value', 12, 2);
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();
            $table->string('status')->default('pending')->index(); // pending | approved | rejected | expired | cancelled
            $table->text('note')->nullable();
            $table->text('reject_reason')->nullable();
            $table->foreignId('created_by')->constrained('users');
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'starts_at', 'ends_at']);
        });

        Schema::create('discount_products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('discount_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['discount_id', 'product_id']);
            $table->index('product_id');
        });

        Schema::table('pos_sale_items', function (Blueprint $table) {
            $table->string('price_category')->default('retail')->after('product_id');
            $table->foreignId('discount_id')->nullable()->after('price_category')->constrained('discounts')->nullOnDelete();
            $table->decimal('discount_amount', 15, 2)->default(0)->after('unit_price');
        });

        Schema::table('invoice_items', function (Blueprint $table) {
            $table->foreignId('discount_id')->nullable()->after('price_category')->constrained('discounts')->nullOnDelete();
            $table->decimal('discount_amount', 15, 2)->default(0)->after('unit_price');
        });

        Schema::table('quotation_items', function (Blueprint $table) {
            $table->foreignId('discount_id')->nullable()->after('price_category')->constrained('discounts')->nullOnDelete();
            $table->decimal('discount_amount', 15, 2)->default(0)->after('unit_price');
        });
    }

    public function down(): void
    {
        Schema::table('quotation_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('discount_id');
            $table->dropColumn('discount_amount');
        });

        Schema::table('invoice_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('discount_id');
            $table->dropColumn('discount_amount');
        });

        Schema::table('pos_sale_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('discount_id');
            $table->dropColumn(['discount_amount', 'price_category']);
        });

        Schema::dropIfExists('discount_products');
        Schema::dropIfExists('discounts');
    }
};
