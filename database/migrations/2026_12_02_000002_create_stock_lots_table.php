<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_lots', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->dateTime('received_at');
            $table->integer('quantity_received');
            $table->integer('quantity_remaining');
            $table->string('movement_type', 40)->nullable();
            $table->string('source_type')->nullable();
            $table->unsignedBigInteger('source_id')->nullable();
            $table->boolean('is_opening')->default(false);
            $table->timestamps();

            $table->index(['branch_id', 'product_id', 'received_at']);
            $table->index(['branch_id', 'quantity_remaining']);
        });

        // Seed one opening lot per in-stock line using the best evidence we
        // have for when those units arrived: the last ledger increase, else
        // the stock row's creation date.
        DB::table('stocks')
            ->where('current_stock', '>', 0)
            ->orderBy('id')
            ->chunkById(500, function ($rows) {
                $ids = $rows->pluck('product_id')->unique()->values();
                $branches = $rows->pluck('branch_id')->unique()->values();

                $lastReceipts = DB::table('stock_adjustments')
                    ->whereIn('branch_id', $branches)
                    ->whereIn('product_id', $ids)
                    ->whereColumn('new_stock', '>', 'old_stock')
                    ->groupBy('branch_id', 'product_id')
                    ->selectRaw('branch_id, product_id, MAX(created_at) AS last_received_at')
                    ->get()
                    ->keyBy(fn ($row) => $row->branch_id.':'.$row->product_id);

                $now = now();
                $data = [];

                foreach ($rows as $row) {
                    $receivedAt = $lastReceipts->get($row->branch_id.':'.$row->product_id)?->last_received_at
                        ?? $row->created_at
                        ?? $now;

                    $data[] = [
                        'product_id' => $row->product_id,
                        'branch_id' => $row->branch_id,
                        'received_at' => $receivedAt,
                        'quantity_received' => (int) $row->current_stock,
                        'quantity_remaining' => (int) $row->current_stock,
                        'movement_type' => 'opening',
                        'is_opening' => true,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }

                DB::table('stock_lots')->insert($data);
            });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_lots');
    }
};
