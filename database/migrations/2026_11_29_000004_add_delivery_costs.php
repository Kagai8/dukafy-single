<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Delivery costs for goods arriving on a purchase order and for stock
     * dispatched to another branch. Internal dispatch costs are not stored —
     * they are derived from the vehicle's fuel top-ups for the delivery day.
     */
    public function up(): void
    {
        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->decimal('delivery_cost', 12, 2)->nullable();
            $table->boolean('delivery_cost_paid')->default(false);
        });

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->foreignId('vehicle_id')->nullable()->constrained('vehicles')->nullOnDelete();
            $table->decimal('delivery_cost', 12, 2)->nullable();
            $table->boolean('delivery_cost_paid')->default(false);
            $table->string('delivery_payment_timing', 20)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->dropConstrainedForeignId('vehicle_id');
            $table->dropColumn(['delivery_cost', 'delivery_cost_paid', 'delivery_payment_timing']);
        });

        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->dropColumn(['delivery_cost', 'delivery_cost_paid']);
        });
    }
};
