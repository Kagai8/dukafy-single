<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sender identity for outgoing mail (purchase orders, later statements).
 * The transport itself stays in the environment: Mailpit in development,
 * an SMTP relay such as Resend in production. The address entered here must
 * sit on the domain verified with that relay in production.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->string('mail_from_name')->nullable()->after('receipt_footer');
            $table->string('mail_from_address')->nullable()->after('mail_from_name');
            $table->string('mail_reply_to')->nullable()->after('mail_from_address');
        });
    }

    public function down(): void
    {
        Schema::table('company_settings', function (Blueprint $table) {
            $table->dropColumn(['mail_from_name', 'mail_from_address', 'mail_reply_to']);
        });
    }
};
