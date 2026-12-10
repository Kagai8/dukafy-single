<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $table->boolean('holds_stock')->default(true)->after('sells_to_customers');
        });

        // Offices and online storefronts do not keep inventory by default.
        DB::table('branches')->whereIn('type', ['office', 'online'])->update(['holds_stock' => false]);
    }

    public function down(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $table->dropColumn('holds_stock');
        });
    }
};
