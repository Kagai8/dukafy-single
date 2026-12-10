<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Cash and card are not M-Pesa accounts: they have no paybill/till type and
     * no business number. The legacy schema required both, which blocked saving
     * either method at a branch.
     */
    public function up(): void
    {
        DB::statement('ALTER TABLE branch_payment_settings DROP CONSTRAINT IF EXISTS store_payment_settings_type_check');
        DB::statement('ALTER TABLE branch_payment_settings DROP CONSTRAINT IF EXISTS branch_payment_settings_type_check');
        DB::statement('ALTER TABLE branch_payment_settings ALTER COLUMN type DROP NOT NULL');
        DB::statement('ALTER TABLE branch_payment_settings ALTER COLUMN business_number DROP NOT NULL');
    }

    public function down(): void
    {
        DB::table('branch_payment_settings')->whereNull('type')->update(['type' => 'till']);
        DB::table('branch_payment_settings')->whereNull('business_number')->update(['business_number' => '']);

        DB::statement('ALTER TABLE branch_payment_settings ALTER COLUMN business_number SET NOT NULL');
        DB::statement('ALTER TABLE branch_payment_settings ALTER COLUMN type SET NOT NULL');
        DB::statement("ALTER TABLE branch_payment_settings ADD CONSTRAINT branch_payment_settings_type_check CHECK (type IN ('paybill', 'till', 'bank_account'))");
    }
};
