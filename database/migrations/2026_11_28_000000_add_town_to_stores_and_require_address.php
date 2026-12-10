<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->string('town')->nullable()->after('address');
        });

        // Existing rows may have no address; fill them before enforcing NOT NULL.
        DB::table('stores')->whereNull('address')->update(['address' => '']);

        Schema::table('stores', function (Blueprint $table) {
            $table->text('address')->nullable(false)->change();
        });
    }

    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->text('address')->nullable()->change();
            $table->dropColumn('town');
        });
    }
};
