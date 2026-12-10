<?php

namespace Tests\Feature\Qa;

use App\Models\BranchPaymentSetting;
use App\Models\CardTransaction;
use App\Models\Payment;
use App\Models\PaymentAttempt;
use App\Models\PosSale;
use App\Support\PesapalGateway;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * QA: Pesapal card payments open a hosted page, confirm by status query and
 * settle exactly one sale per confirmed order.
 */
class PesapalCardTest extends QaTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Cache::flush();
    }

    private function pesapalSetting(array $overrides = []): BranchPaymentSetting
    {
        return BranchPaymentSetting::create(array_merge([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'pesapal',
            'environment' => 'sandbox',
            'config' => ['auth_mode' => 'live'],
            'credentials' => [
                'consumer_key' => 'qa-pesapal-key',
                'consumer_secret' => 'qa-pesapal-secret',
            ],
            'is_active' => true,
        ], $overrides));
    }

    private function fakePesapal(array $status = []): void
    {
        Http::fake([
            'cybqa.pesapal.com/pesapalv3/api/Auth/RequestToken' => Http::response(['token' => 'qa-token']),
            'cybqa.pesapal.com/pesapalv3/api/URLSetup/RegisterIPN' => Http::response(['ipn_id' => 'qa-ipn']),
            'cybqa.pesapal.com/pesapalv3/api/Transactions/SubmitOrderRequest' => Http::response([
                'redirect_url' => 'https://cybqa.pesapal.com/pesapalv3/pay/QA',
                'order_tracking_id' => 'TRACK-QA-1',
                'merchant_reference' => 'MERCH-QA-1',
            ]),
            'cybqa.pesapal.com/pesapalv3/api/Transactions/GetTransactionStatus*' => Http::response(
                $status ?: ['status_code' => 0, 'payment_status_description' => 'Pending'],
            ),
        ]);
    }

    private function attempt(
        ?BranchPaymentSetting $setting = null,
        string $reference = 'CARD-QA1',
        float $amount = 150,
        string $tracking = 'TRACK-QA-1',
    ): PaymentAttempt {
        return PaymentAttempt::create([
            'branch_id' => $this->admin->branch_id,
            'branch_payment_setting_id' => $setting?->id,
            'method' => 'card',
            'provider' => 'pesapal',
            'amount' => $amount,
            'currency' => 'KES',
            'status' => 'pending',
            'reference' => $reference,
            'checkout_request_id' => $tracking,
        ]);
    }

    public function test_initiate_opens_a_pesapal_order_and_keeps_a_pending_attempt(): void
    {
        $setting = $this->pesapalSetting();
        $this->fakePesapal();

        $response = $this->actingAs($this->admin)
            ->postJson(route('card.initiate'), ['amount' => 150])
            ->assertOk()
            ->assertJsonPath('redirect_url', 'https://cybqa.pesapal.com/pesapalv3/pay/QA');

        $reference = $response->json('reference');
        $this->assertStringStartsWith('CARD-', $reference);

        $attempt = PaymentAttempt::firstOrFail();
        $this->assertSame('pending', $attempt->status);
        $this->assertSame('TRACK-QA-1', $attempt->checkout_request_id);
        $this->assertSame('pesapal', $attempt->provider);
        $this->assertEquals(150, $attempt->amount);
        $this->assertSame($reference, $attempt->reference);
        $this->assertSame($this->admin->branch_id, $attempt->branch_id);

        Http::assertSent(function ($request) use ($setting) {
            if (! str_contains($request->url(), '/api/URLSetup/RegisterIPN')) {
                return false;
            }

            return $request['url'] === $setting->cardIpnUrl()
                && $request['ipn_notification_type'] === 'GET';
        });

        Http::assertSent(function ($request) use ($setting, $reference) {
            if (! str_contains($request->url(), '/api/Transactions/SubmitOrderRequest')) {
                return false;
            }

            return $request['id'] === $reference
                && $request['currency'] === 'KES'
                && (float) $request['amount'] === 150.0
                && $request['callback_url'] === $setting->cardReturnUrl()
                && $request['notification_id'] === 'qa-ipn';
        });
    }

    public function test_initiate_is_refused_when_card_is_not_set_up(): void
    {
        Http::fake();

        $this->actingAs($this->admin)
            ->postJson(route('card.initiate'), ['amount' => 150])
            ->assertStatus(400)
            ->assertJsonPath(
                'error',
                'Card payments are not enabled for this branch. Turn on the card setting in Payment Settings.',
            );

        Http::assertNothingSent();
        $this->assertDatabaseCount('payment_attempts', 0);
    }

    public function test_initiate_rejects_a_bad_key_with_the_pesapal_message(): void
    {
        $this->pesapalSetting();
        Http::fake([
            'cybqa.pesapal.com/pesapalv3/api/Auth/RequestToken' => Http::response(['error' => 'invalid_credentials'], 401),
        ]);

        $this->actingAs($this->admin)
            ->postJson(route('card.initiate'), ['amount' => 150])
            ->assertStatus(400)
            ->assertJsonPath(
                'error',
                'Pesapal rejected the login. Check the consumer key and secret in Payment Settings.',
            );

        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'SubmitOrderRequest'));
    }

    public function test_status_completes_the_attempt_when_pesapal_confirms_it(): void
    {
        $setting = $this->pesapalSetting();
        $attempt = $this->attempt($setting);

        $this->fakePesapal([
            'status_code' => 1,
            'payment_status_description' => 'Completed',
            'confirmation_code' => 'PP-CODE-1',
            'payment_method' => 'Visa',
            'amount' => 150,
        ]);

        $this->actingAs($this->admin)
            ->getJson(route('card.status', $attempt->id))
            ->assertOk()
            ->assertJsonPath('status', 'completed')
            ->assertJsonPath('reference', 'CARD-QA1');

        $this->assertSame('completed', $attempt->fresh()->status);

        Http::assertSent(fn ($request) => str_contains($request->url(), '/api/Transactions/GetTransactionStatus')
            && str_contains($request->url(), 'orderTrackingId=TRACK-QA-1'));
    }

    public function test_status_fails_the_attempt_when_the_amount_does_not_match(): void
    {
        $setting = $this->pesapalSetting();
        $attempt = $this->attempt($setting);

        $this->fakePesapal([
            'status_code' => 1,
            'payment_status_description' => 'Completed',
            'amount' => 100,
        ]);

        $this->actingAs($this->admin)
            ->getJson(route('card.status', $attempt->id))
            ->assertOk()
            ->assertJsonPath('status', 'failed');

        $this->assertStringContainsString('KES 100.00', $attempt->fresh()->result_desc);
        $this->assertStringContainsString('KES 150.00', $attempt->fresh()->result_desc);
    }

    public function test_status_ignores_attempts_from_another_branch(): void
    {
        $attempt = $this->attempt();

        $outsider = \App\Models\User::create([
            'name' => 'QA Card Outsider',
            'email' => 'qa.card.outsider@example.test',
            'password' => bcrypt('password'),
            'branch_id' => $this->branch->id,
        ]);

        Http::fake();

        $this->actingAs($outsider)
            ->getJson(route('card.status', $attempt->id))
            ->assertOk()
            ->assertJsonPath('status', 'pending');

        Http::assertNothingSent();
        $this->assertSame('pending', $attempt->fresh()->status);
    }

    public function test_claim_settles_one_order_once_and_only_in_its_branch(): void
    {
        $attempt = $this->attempt();
        $attempt->update(['status' => 'completed']);

        $this->assertNull(
            PesapalGateway::claim((int) $this->branch->id, 'CARD-QA1', 150),
            'A confirmed card order must not settle a payment in another branch.',
        );

        $this->assertNotNull(PesapalGateway::claim((int) $this->admin->branch_id, 'CARD-QA1', 150));
        $this->assertNotNull($attempt->fresh()->claimed_at);

        $this->assertNull(
            PesapalGateway::claim((int) $this->admin->branch_id, 'CARD-QA1', 150),
            'A repeated claim must not settle the same order twice.',
        );
    }

    public function test_claim_requires_the_confirmed_amount(): void
    {
        $attempt = $this->attempt();
        $attempt->update(['status' => 'completed']);

        $this->assertNull(PesapalGateway::claim((int) $this->admin->branch_id, 'CARD-QA1', 100));
        $this->assertNull($attempt->fresh()->claimed_at);
    }

    public function test_ipn_confirms_the_payment_behind_its_own_token(): void
    {
        $owner = $this->pesapalSetting();
        $attempt = $this->attempt($owner);

        $stranger = $this->pesapalSetting([
            'branch_id' => $this->branch->id,
            'credentials' => ['consumer_key' => 'other-key', 'consumer_secret' => 'other-secret'],
        ]);

        $this->fakePesapal([
            'status_code' => 1,
            'payment_status_description' => 'Completed',
            'amount' => 150,
        ]);

        $this->postJson('/card/pesapal/ipn/'.$stranger->webhook_token, [
            'orderTrackingId' => 'TRACK-QA-1',
            'orderNotificationType' => 'IPNCHANGE',
        ])->assertOk();

        $this->assertSame('pending', $attempt->fresh()->status, 'A foreign IPN must not settle the payment.');

        $response = $this->postJson('/card/pesapal/ipn/'.$owner->webhook_token, [
            'orderTrackingId' => 'TRACK-QA-1',
            'orderNotificationType' => 'IPNCHANGE',
        ]);

        $response->assertOk()
            ->assertJsonPath('orderTrackingId', 'TRACK-QA-1')
            ->assertJsonPath('orderMerchantReference', 'CARD-QA1')
            ->assertJsonPath('status', 200);

        $this->assertSame('completed', $attempt->fresh()->status);
    }

    public function test_return_page_confirms_the_payment_and_shows_the_outcome(): void
    {
        $setting = $this->pesapalSetting();
        $attempt = $this->attempt($setting);

        $this->fakePesapal([
            'status_code' => 1,
            'payment_status_description' => 'Completed',
            'amount' => 150,
        ]);

        $this->get('/card/pesapal/return/'.$setting->webhook_token.'?orderTrackingId=TRACK-QA-1')
            ->assertOk()
            ->assertSee('Payment received');

        $this->assertSame('completed', $attempt->fresh()->status);
    }

    public function test_return_and_ipn_urls_are_hidden_behind_the_setting_token(): void
    {
        $this->get('/card/pesapal/return/not-a-real-token')->assertNotFound();
        $this->postJson('/card/pesapal/ipn/not-a-real-token', [])->assertNotFound();
    }

    public function test_pesapal_settings_require_a_key_and_keep_a_blank_secret(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), [
                'method' => 'card',
                'provider' => 'pesapal',
                'environment' => 'sandbox',
                'is_active' => true,
            ])
            ->assertSessionHasErrors('consumer_key');

        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), [
                'method' => 'card',
                'provider' => 'pesapal',
                'environment' => 'sandbox',
                'consumer_key' => 'qa-key',
                'consumer_secret' => 'qa-secret',
                'is_active' => true,
            ])
            ->assertRedirect();

        $setting = BranchPaymentSetting::where('method', 'card')->firstOrFail();
        $this->assertSame('pesapal', $setting->provider);
        $this->assertSame('qa-key', $setting->getCredential('consumer_key'));
        $this->assertSame('qa-secret', $setting->getCredential('consumer_secret'));

        $this->actingAs($this->admin)
            ->put(route('payment-settings.update', $setting->id), [
                'method' => 'card',
                'provider' => 'pesapal',
                'environment' => 'production',
                'consumer_key' => '',
                'consumer_secret' => '',
                'is_active' => true,
            ])
            ->assertRedirect();

        $setting = $setting->fresh();
        $this->assertSame('production', $setting->environment);
        $this->assertSame('qa-key', $setting->getCredential('consumer_key'), 'A blank key keeps the stored one.');
        $this->assertSame('qa-secret', $setting->getCredential('consumer_secret'), 'A blank secret keeps the stored one.');
    }

    public function test_manual_card_settings_still_work_without_pesapal(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), [
                'method' => 'card',
                'provider' => 'card',
                'auth_mode' => 'simulated',
                'bank_name' => 'Equity',
                'is_active' => true,
            ])
            ->assertRedirect();

        $setting = BranchPaymentSetting::where('method', 'card')->firstOrFail();
        $this->assertSame('card', $setting->provider);
        $this->assertSame('simulated', $setting->configValue('auth_mode'));
        $this->assertSame([], $setting->credentials);
    }

    private function posPayload(float $amount): array
    {
        return [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [['id' => $this->productA->id, 'qty' => 2, 'price' => $amount / 2, 'priceType' => 'retail']],
            'payments' => [[
                'amount' => $amount,
                'method' => 'card',
                'gateway' => 'pesapal',
                'transaction_ref' => 'CARD-QA1',
                'card_auth_code' => 'CARD-QA1',
            ]],
        ];
    }

    public function test_a_confirmed_pesapal_order_settles_the_pos_sale_once(): void
    {
        $setting = $this->pesapalSetting();
        $attempt = $this->attempt($setting, 'CARD-QA1', 200);
        $attempt->update(['status' => 'completed']);

        $this->actingAs($this->admin)
            ->post(route('pos.store'), $this->posPayload(200))
            ->assertRedirect();

        $this->assertNotNull($attempt->fresh()->claimed_at);

        $payment = Payment::latest('id')->firstOrFail();
        $this->assertSame('card', $payment->method);
        $this->assertSame('pesapal', $payment->gateway);
        $this->assertSame('CARD-QA1', $payment->transaction_ref);

        $this->assertSame(1, PosSale::withoutGlobalScopes()->count());
        $this->assertSame(1, CardTransaction::count());

        $this->actingAs($this->admin)
            ->post(route('pos.store'), $this->posPayload(200))
            ->assertSessionHas('error');

        $this->assertSame(1, PosSale::withoutGlobalScopes()->count(), 'A used order must not settle a second sale.');
    }

    public function test_an_unconfirmed_pesapal_line_is_refused_at_checkout(): void
    {
        $setting = $this->pesapalSetting();
        $this->attempt($setting);

        $this->actingAs($this->admin)
            ->post(route('pos.store'), $this->posPayload(200))
            ->assertSessionHas('error');

        $this->assertSame(0, PosSale::withoutGlobalScopes()->count());
        $this->assertSame(0, CardTransaction::count());
    }
}
