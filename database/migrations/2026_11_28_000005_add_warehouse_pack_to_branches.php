<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $table->string('warehouse_pack', 20)->default('none')->after('holds_stock');
            $table->json('warehouse_features')->nullable()->after('warehouse_pack');
        });
    }

    public function down(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $table->dropColumn(['warehouse_pack', 'warehouse_features']);
        });
    }
};
