<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pick & pack evidence for outbound loads. A pick line is a snapshot of the
 * bin(s) the warehouse was told to collect from; confirming it records what
 * was actually picked. Stock itself still leaves the branch when the transfer
 * is sent, so these tables never move the ledger.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_transfer_pick_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('stock_transfer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('stock_transfer_item_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('warehouse_location_id')->nullable()->constrained()->nullOnDelete();
            $table->string('location_label', 120)->nullable();
            $table->integer('quantity');
            $table->integer('picked_quantity')->nullable();
            $table->timestamps();
        });

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->timestamp('picked_at')->nullable();
            $table->foreignId('picked_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('packed_at')->nullable();
            $table->foreignId('packed_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedSmallInteger('pack_boxes')->nullable();
            $table->boolean('pack_sealed')->default(false);
            $table->text('pack_notes')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->dropConstrainedForeignId('picked_by_id');
            $table->dropConstrainedForeignId('packed_by_id');
            $table->dropColumn(['picked_at', 'packed_at', 'pack_boxes', 'pack_sealed', 'pack_notes']);
        });

        Schema::dropIfExists('stock_transfer_pick_lines');
    }
};
