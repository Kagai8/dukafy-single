<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->boolean('tax_enabled')->default(false)->after('tax_pin');
            $table->boolean('vat_registered')->default(false)->after('tax_enabled');
            $table->string('vat_number', 50)->nullable()->after('vat_registered');
            $table->string('default_tax_class', 20)->default('standard')->after('vat_number');
            $table->boolean('prices_include_tax')->default(true)->after('default_tax_class');
        });

        Schema::table('products', function (Blueprint $table) {
            // Null means "use the company's default tax class".
            $table->string('tax_class', 20)->nullable()->after('buying_price');
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn('tax_class');
        });

        Schema::table('company_settings', function (Blueprint $table) {
            $table->dropColumn([
                'tax_enabled',
                'vat_registered',
                'vat_number',
                'default_tax_class',
                'prices_include_tax',
            ]);
        });
    }
};
