<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->string('scale_value_mode', 10)->default('weight')->after('modules');
            $table->decimal('scale_minimum_charge', 10, 2)->default(0)->after('scale_value_mode');
        });
    }

    public function down(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->dropColumn(['scale_value_mode', 'scale_minimum_charge']);
        });
    }
};
