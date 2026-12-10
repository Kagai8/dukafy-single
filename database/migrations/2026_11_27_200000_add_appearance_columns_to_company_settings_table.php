<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->string('palette', 7)->nullable()->after('logo_path');
            $table->unsignedTinyInteger('corner_radius')->nullable()->default(50)->after('palette');
            $table->string('density', 20)->default('comfortable')->after('corner_radius');
            $table->string('sidebar_style', 20)->default('expanded')->after('density');
        });
    }

    public function down(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->dropColumn(['palette', 'corner_radius', 'density', 'sidebar_style']);
        });
    }
};
