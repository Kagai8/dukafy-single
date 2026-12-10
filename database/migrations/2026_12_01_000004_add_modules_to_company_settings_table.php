<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->json('modules')->nullable()->after('sidebar_style');
        });

        // Warehousing ships on: existing installs keep every module they had.
        DB::table('company_settings')->update([
            'modules' => json_encode(['warehousing' => true]),
        ]);
    }

    public function down(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->dropColumn('modules');
        });
    }
};
