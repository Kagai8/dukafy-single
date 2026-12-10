<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        // ---- Branch payment settings: method-agnostic, encrypted, testable ----
        Schema::table('branch_payment_settings', function (Blueprint $table) {
            $table->string('method', 20)->default('mpesa')->after('branch_id');
            $table->string('environment', 20)->default('sandbox')->after('type');
            // Non-secret provider settings (merchant label, terminal id, callback override...).
            $table->json('config')->nullable()->after('credentials');
            // Secrets live encrypted in a text column; `credentials` stays as a
            // legacy fallback until every row has been re-saved.
            $table->text('credentials_encrypted')->nullable()->after('credentials');
            $table->string('webhook_token', 64)->nullable()->unique();
            $table->timestamp('last_tested_at')->nullable();
            $table->string('last_test_status', 20)->nullable();
        });

        foreach (DB::table('branch_payment_settings')->orderBy('id')->get() as $row) {
            $creds = json_decode((string) $row->credentials, true);
            if (is_array($creds) && $creds !== []) {
                DB::table('branch_payment_settings')->where('id', $row->id)->update([
                    'credentials_encrypted' => Crypt::encryptString(json_encode($creds)),
                    'credentials' => null,
                ]);
            }
            DB::table('branch_payment_settings')->where('id', $row->id)->update([
                'method' => $row->provider === 'mpesa' ? 'mpesa' : ($row->provider ?: 'mpesa'),
                'environment' => $creds['env'] ?? 'sandbox',
                'webhook_token' => Str::random(48),
            ]);
        }

        // ---- Every gateway attempt is auditable ----
        Schema::create('payment_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_payment_setting_id')->nullable()->constrained()->nullOnDelete();
            $table->string('method', 20);
            $table->string('provider', 40)->nullable();
            $table->decimal('amount', 15, 2);
            $table->string('currency', 3)->default('KES');
            $table->string('status', 20)->default('initiated');
            $table->string('reference', 120)->nullable()->index();
            $table->string('phone', 20)->nullable();
            $table->string('checkout_request_id', 120)->nullable()->index();
            $table->string('merchant_request_id', 120)->nullable();
            $table->nullableMorphs('payable');
            $table->json('request_payload')->nullable();
            $table->json('response_payload')->nullable();
            $table->string('result_desc', 255)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });

        // ---- Sales ledger keeps the settled amount ----
        Schema::table('sales', function (Blueprint $table) {
            $table->decimal('paid_amount', 15, 2)->default(0)->after('total_amount');
        });

        // ---- Debt attribution and write-off metadata ----
        Schema::table('customer_debts', function (Blueprint $table) {
            $table->foreignId('branch_id')->nullable()->after('customer_id')->constrained()->nullOnDelete();
            $table->foreignId('user_id')->nullable()->after('branch_id')->constrained()->nullOnDelete();
            $table->string('notes', 500)->nullable();
            $table->timestamp('settled_at')->nullable();
            $table->timestamp('written_off_at')->nullable();
        });

        Schema::create('debt_allocations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('debt_repayment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_debt_id')->constrained()->cascadeOnDelete();
            $table->decimal('amount', 15, 2);
            $table->timestamps();
        });

        // ---- Payments: gateway metadata + fast lookup for idempotency ----
        Schema::table('payments', function (Blueprint $table) {
            $table->string('gateway', 40)->nullable()->after('method');
            $table->json('meta')->nullable();
            $table->index('transaction_ref');
        });

        Schema::table('payment_to_customers', function (Blueprint $table) {
            // branch_id and user_id already exist on this table from the branch rename.
            $table->string('reference', 120)->nullable()->after('method');
        });
    }

    public function down(): void
    {
        Schema::table('payment_to_customers', function (Blueprint $table) {
            $table->dropColumn('reference');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->dropIndex(['transaction_ref']);
            $table->dropColumn(['gateway', 'meta']);
        });

        Schema::dropIfExists('debt_allocations');

        Schema::table('customer_debts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('branch_id');
            $table->dropConstrainedForeignId('user_id');
            $table->dropColumn(['notes', 'settled_at', 'written_off_at']);
        });

        Schema::table('sales', function (Blueprint $table) {
            $table->dropColumn('paid_amount');
        });

        Schema::dropIfExists('payment_attempts');

        Schema::table('branch_payment_settings', function (Blueprint $table) {
            $table->dropUnique(['webhook_token']);
            $table->dropColumn(['method', 'environment', 'config', 'credentials_encrypted', 'webhook_token', 'last_tested_at', 'last_test_status']);
        });
    }
};
