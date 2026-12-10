<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('units', function (Blueprint $table) {
            // "count" units sell in whole pieces (Packets, Boxes);
            // "measure" units sell by weight or volume (Kilogram, Litre).
            $table->string('sold_by', 20)->default('count')->after('code');
        });

        DB::table('units')
            ->whereIn(DB::raw('lower(code)'), ['kgs', 'g(s)', 'l(s)', 'ml(s)'])
            ->update(['sold_by' => 'measure']);

        Schema::table('products', function (Blueprint $table) {
            // PLU / scale code printed on a weighing-scale label.
            $table->string('plu', 20)->nullable()->unique()->after('barcode');
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropUnique(['plu']);
            $table->dropColumn('plu');
        });

        Schema::table('units', function (Blueprint $table) {
            $table->dropColumn('sold_by');
        });
    }
};
