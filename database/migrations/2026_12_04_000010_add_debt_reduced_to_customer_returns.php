<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customer_returns', function (Blueprint $table) {
            // How much of an on-account return actually reduced an open debt, so
            // cancelling the return can put exactly that amount back.
            $table->decimal('debt_reduced_amount', 15, 2)->default(0)->after('refunded_amount');
        });
    }

    public function down(): void
    {
        Schema::table('customer_returns', function (Blueprint $table) {
            $table->dropColumn('debt_reduced_amount');
        });
    }
};
