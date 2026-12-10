<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('supplier_delivery_schedules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignId('supplier_id')->constrained()->cascadeOnDelete();
            $table->string('cadence_type', 12);
            $table->unsignedSmallInteger('interval_days')->nullable();
            $table->unsignedTinyInteger('weekday')->nullable();
            $table->date('next_expected_date');
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->foreignId('created_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['branch_id', 'is_active']);
        });

        Schema::create('supplier_delivery_schedule_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('supplier_delivery_schedule_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('quantity');
            $table->decimal('unit_cost', 12, 2)->nullable();
            $table->timestamps();

            $table->unique(['supplier_delivery_schedule_id', 'product_id'], 'schedule_item_unique');
        });

        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->foreignId('supplier_delivery_schedule_id')->nullable()->after('branch_id')
                ->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('purchase_orders', function (Blueprint $table) {
            $table->dropConstrainedForeignId('supplier_delivery_schedule_id');
        });

        Schema::dropIfExists('supplier_delivery_schedule_items');
        Schema::dropIfExists('supplier_delivery_schedules');
    }
};
