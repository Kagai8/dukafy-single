<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_supplier', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('supplier_id')->constrained()->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['product_id', 'supplier_id']);
        });

        // Backfill the primary supplier so existing products keep their link.
        DB::table('products')
            ->whereNotNull('supplier_id')
            ->select('id', 'supplier_id')
            ->orderBy('id')
            ->chunk(500, function ($products) {
                $now = now();
                $rows = $products->map(fn ($product) => [
                    'product_id' => $product->id,
                    'supplier_id' => $product->supplier_id,
                    'created_at' => $now,
                    'updated_at' => $now,
                ])->all();

                DB::table('product_supplier')->insertOrIgnore($rows);
            });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_supplier');
    }
};
