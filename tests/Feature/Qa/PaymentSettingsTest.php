<?php

namespace Tests\Feature\Qa;

use App\Models\BranchPaymentSetting;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: each branch configures cash, card and M-Pesa without a code change.
 */
class PaymentSettingsTest extends QaTestCase
{
    private function mpesaPayload(array $overrides = []): array
    {
        return array_merge([
            'method' => 'mpesa',
            'type' => 'paybill',
            'business_number' => '174379',
            'account_number' => 'INV-001',
            'environment' => 'sandbox',
            'consumer_key' => 'qa-consumer-key',
            'consumer_secret' => 'qa-consumer-secret',
            'passkey' => 'qa-passkey',
            'callback_url' => '',
            'is_active' => true,
        ], $overrides);
    }

    private function createMpesa(array $overrides = []): BranchPaymentSetting
    {
        return BranchPaymentSetting::create(array_merge([
            'branch_id' => $this->admin->branch_id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'type' => 'paybill',
            'environment' => 'sandbox',
            'business_number' => '174379',
            'account_number' => 'INV-001',
            'credentials' => [
                'consumer_key' => 'qa-consumer-key',
                'consumer_secret' => 'qa-consumer-secret',
                'passkey' => 'qa-passkey',
            ],
            'is_active' => true,
        ], $overrides));
    }

    public function test_cash_and_card_settings_are_saved_per_branch(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), ['method' => 'cash'])
            ->assertSessionHas('success');

        $cash = BranchPaymentSetting::where('branch_id', $this->admin->branch_id)
            ->where('method', 'cash')->firstOrFail();

        $this->assertSame('cash', $cash->provider);
        $this->assertTrue($cash->is_active);
        $this->assertSame([], $cash->credentials);

        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), [
                'method' => 'card',
                'provider' => 'card',
                'auth_mode' => 'simulated',
                'bank_name' => 'KCB',
                'is_active' => true,
            ])->assertSessionHas('success');

        $card = BranchPaymentSetting::where('branch_id', $this->admin->branch_id)
            ->where('method', 'card')->firstOrFail();

        $this->assertSame('simulated', $card->configValue('auth_mode'));
        $this->assertSame('KCB', $card->configValue('bank_name'));

        $this->actingAs($this->admin)
            ->post(route('payment-settings.test', $card->id))
            ->assertSessionHas('success');

        $this->assertSame('ok', $card->fresh()->last_test_status);
    }

    public function test_live_card_requires_a_terminal_id(): void
    {
        $payload = [
            'method' => 'card',
            'provider' => 'card',
            'auth_mode' => 'live',
            'bank_name' => 'Equity',
            'is_active' => true,
        ];

        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), $payload)
            ->assertSessionHasErrors('terminal_id');

        $this->assertDatabaseMissing('branch_payment_settings', [
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
        ]);

        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), $payload + ['terminal_id' => 'TERM-001'])
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success');

        $card = BranchPaymentSetting::where('branch_id', $this->admin->branch_id)
            ->where('method', 'card')->firstOrFail();

        $this->assertSame('TERM-001', $card->configValue('terminal_id'));
        $this->assertSame('Card settings saved.', session('success'));
    }

    public function test_mpesa_paybill_and_till_are_both_supported(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), $this->mpesaPayload())
            ->assertSessionHas('success');

        $paybill = BranchPaymentSetting::where('branch_id', $this->admin->branch_id)
            ->where('method', 'mpesa')->firstOrFail();

        $this->assertSame('paybill', $paybill->type);
        $this->assertSame('INV-001', $paybill->account_number);
        $this->assertSame('qa-passkey', $paybill->getCredential('passkey'));
        $this->assertStringContainsString('/mpesa/callback/'.$paybill->webhook_token, $paybill->callbackUrl());

        $raw = DB::table('branch_payment_settings')->where('id', $paybill->id)->first();
        $this->assertNull($raw->credentials, 'Legacy plaintext column must stay empty.');
        $this->assertNotNull($raw->credentials_encrypted);
        $this->assertStringNotContainsString('qa-consumer-secret', $raw->credentials_encrypted, 'Secrets are encrypted at rest.');

        $this->actingAs($this->admin)
            ->put(route('payment-settings.update', $paybill->id), $this->mpesaPayload([
                'type' => 'till',
                'account_number' => 'SHOULD-BE-CLEARED',
                'business_number' => '400200',
            ]))->assertSessionHas('success');

        $till = $paybill->fresh();
        $this->assertSame('till', $till->type);
        $this->assertNull($till->account_number, 'Till mode does not use an account number.');
        $this->assertSame('400200', $till->business_number);
    }

    public function test_mpesa_requires_an_account_number_for_paybill_only(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), $this->mpesaPayload(['account_number' => '']))
            ->assertSessionHasErrors('account_number');

        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), $this->mpesaPayload([
                'type' => 'till',
                'account_number' => '',
            ]))->assertSessionHasNoErrors();
    }

    public function test_callback_override_must_be_public_https(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), $this->mpesaPayload([
                'callback_url' => 'http://example.test/mpesa/callback',
            ]))->assertSessionHasErrors('callback_url');
    }

    public function test_blank_secrets_keep_the_stored_credentials(): void
    {
        $setting = $this->createMpesa();

        $this->actingAs($this->admin)
            ->put(route('payment-settings.update', $setting->id), $this->mpesaPayload([
                'consumer_key' => '',
                'consumer_secret' => '',
                'passkey' => '',
                'business_number' => '999999',
            ]))->assertSessionHas('success');

        $updated = $setting->fresh();
        $this->assertSame('999999', $updated->business_number);
        $this->assertSame('qa-consumer-key', $updated->getCredential('consumer_key'));
        $this->assertSame('qa-consumer-secret', $updated->getCredential('consumer_secret'));
        $this->assertSame('qa-passkey', $updated->getCredential('passkey'));
    }

    public function test_rotating_the_callback_changes_the_url_immediately(): void
    {
        $setting = $this->createMpesa();
        $before = $setting->webhook_token;

        $this->actingAs($this->admin)
            ->post(route('payment-settings.webhook', $setting->id))
            ->assertSessionHas('success');

        $after = $setting->fresh();
        $this->assertNotSame($before, $after->webhook_token);
        $this->assertStringContainsString('/mpesa/callback/'.$after->webhook_token, $after->callbackUrl());
    }

    public function test_a_method_can_be_hidden_and_shown_but_mpesa_needs_credentials_first(): void
    {
        $card = BranchPaymentSetting::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'card',
            'environment' => 'sandbox',
            'config' => ['auth_mode' => 'simulated'],
            'is_active' => true,
        ]);

        $this->actingAs($this->admin)
            ->patch(route('payment-settings.toggle', $card->id))
            ->assertSessionHas('success');

        $this->assertFalse($card->fresh()->is_active);

        $this->actingAs($this->admin)
            ->patch(route('payment-settings.toggle', $card->id))
            ->assertSessionHas('success');

        $this->assertTrue($card->fresh()->is_active);

        $incomplete = BranchPaymentSetting::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'type' => 'till',
            'environment' => 'sandbox',
            'business_number' => '400200',
            'credentials' => [],
            'is_active' => false,
        ]);

        $this->actingAs($this->admin)
            ->patch(route('payment-settings.toggle', $incomplete->id))
            ->assertSessionHas('error');

        $this->assertFalse($incomplete->fresh()->is_active);
    }

    public function test_mpesa_test_records_a_successful_daraja_login(): void
    {
        $setting = $this->createMpesa();

        Http::fake([
            'sandbox.safaricom.co.ke/*' => Http::response(['access_token' => 'qa-token', 'expires_in' => 3599]),
        ]);

        $this->actingAs($this->admin)
            ->post(route('payment-settings.test', $setting->id))
            ->assertSessionHas('success');

        $passed = $setting->fresh();
        $this->assertSame('ok', $passed->last_test_status);
        $this->assertNotNull($passed->last_tested_at);
    }

    public function test_mpesa_test_records_a_rejected_login(): void
    {
        $setting = $this->createMpesa();

        Http::fake([
            'sandbox.safaricom.co.ke/*' => Http::response(['errorMessage' => 'Invalid credentials'], 400),
        ]);

        $this->actingAs($this->admin)
            ->post(route('payment-settings.test', $setting->id))
            ->assertSessionHas('error');

        $this->assertSame('failed', $setting->fresh()->last_test_status);
    }

    public function test_settings_and_actions_are_scoped_to_the_users_branch(): void
    {
        $this->createMpesa();

        $other = BranchPaymentSetting::create([
            'branch_id' => $this->branch->id,
            'method' => 'cash',
            'provider' => 'cash',
            'environment' => 'live',
            'is_active' => true,
        ]);

        $this->actingAs($this->admin)
            ->get(route('payment-settings.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->component('payment-settings/index')
                ->has('settings', 1)
                ->where('settings.0.method', 'mpesa')
                ->where('branch.id', $this->admin->branch_id));

        $this->actingAs($this->admin)
            ->put(route('payment-settings.update', $other->id), ['method' => 'cash'])
            ->assertNotFound();

        $this->actingAs($this->admin)
            ->delete(route('payment-settings.destroy', $other->id))
            ->assertNotFound();

        $this->assertDatabaseHas('branch_payment_settings', ['id' => $other->id]);
    }

    public function test_shared_payment_methods_reflect_active_toggles(): void
    {
        $this->actingAs($this->admin)
            ->get(route('payment-settings.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('paymentMethods.methods', ['cash'])
                ->where('paymentMethods.card_mode', 'simulated'));

        BranchPaymentSetting::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'card',
            'environment' => 'sandbox',
            'config' => ['auth_mode' => 'live', 'terminal_id' => 'T-01'],
            'is_active' => true,
        ]);
        $this->createMpesa(['is_active' => false]);

        $this->actingAs($this->admin)
            ->get(route('payment-settings.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('paymentMethods.methods', ['cash', 'card'])
                ->where('paymentMethods.card_mode', 'live'));
    }

    public function test_payment_settings_page_needs_its_permission(): void
    {
        $clerk = User::create([
            'name' => 'QA Cashier',
            'email' => 'qa.cashier@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);

        $this->actingAs($clerk)
            ->get(route('payment-settings.index'))
            ->assertForbidden();
    }
}
