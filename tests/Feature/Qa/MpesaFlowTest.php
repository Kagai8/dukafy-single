<?php

namespace Tests\Feature\Qa;

use App\Models\BranchPaymentSetting;
use App\Models\MpesaTransaction;
use App\Models\PaymentAttempt;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;

/**
 * QA: STK push and callbacks follow the branch's saved setting and never leak
 * a payment across branches.
 */
class MpesaFlowTest extends QaTestCase
{
    private function mpesaSetting(array $overrides = []): BranchPaymentSetting
    {
        return BranchPaymentSetting::create(array_merge([
            'branch_id' => $this->admin->branch_id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'type' => 'paybill',
            'environment' => 'sandbox',
            'business_number' => '174379',
            'account_number' => 'INV-9',
            'config' => ['callback_url' => 'https://shop.example.test/mpesa/callback/qa'],
            'credentials' => [
                'consumer_key' => 'qa-consumer-key',
                'consumer_secret' => 'qa-consumer-secret',
                'passkey' => 'qa-passkey',
            ],
            'is_active' => true,
        ], $overrides));
    }

    private function fakeDaraja(): void
    {
        Http::fake([
            'sandbox.safaricom.co.ke/oauth/*' => Http::response(['access_token' => 'qa-token']),
            'sandbox.safaricom.co.ke/mpesa/stkpush/*' => Http::response([
                'ResponseCode' => '0',
                'ResponseDescription' => 'Success. Request accepted for processing',
                'MerchantRequestID' => 'MERCHANT-QA',
                'CheckoutRequestID' => 'CHK-QA-1',
            ]),
        ]);
    }

    private function callbackPayload(string $checkoutId, string $receipt = 'QARCP123', int $amount = 2): array
    {
        return [
            'Body' => [
                'stkCallback' => [
                    'MerchantRequestID' => 'MERCHANT-QA',
                    'CheckoutRequestID' => $checkoutId,
                    'ResultCode' => 0,
                    'ResultDesc' => 'The service request is processed successfully.',
                    'CallbackMetadata' => [
                        'Item' => [
                            ['Name' => 'Amount', 'Value' => $amount],
                            ['Name' => 'MpesaReceiptNumber', 'Value' => $receipt],
                            ['Name' => 'PhoneNumber', 'Value' => 254722988486],
                        ],
                    ],
                ],
            ],
        ];
    }

    public function test_stk_push_uses_the_paybill_setting_and_creates_a_pending_transaction(): void
    {
        $this->mpesaSetting();
        $this->fakeDaraja();

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.stk-push'), [
                'phone' => '0722988486',
                'amount' => 2,
                'payable_type' => 'invoice',
                'payable_id' => 77,
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('checkout_request_id', 'CHK-QA-1');

        $transaction = MpesaTransaction::firstOrFail();
        $this->assertSame('PENDING', $transaction->status);
        $this->assertSame('174379', $transaction->business_shortcode);
        $this->assertSame('254722988486', $transaction->msisdn);
        $this->assertEquals(2, $transaction->amount);

        $attempt = PaymentAttempt::firstOrFail();
        $this->assertSame('pending', $attempt->status);
        $this->assertSame('CHK-QA-1', $attempt->checkout_request_id);
        $this->assertSame($this->admin->branch_id, $attempt->branch_id);

        Http::assertSent(function ($request) {
            if (! str_contains($request->url(), '/mpesa/stkpush/v1/processrequest')) {
                return false;
            }

            return $request['TransactionType'] === 'CustomerPayBillOnline'
                && (int) $request['Amount'] === 2
                && $request['PartyB'] === '174379'
                && $request['PartyA'] === '254722988486'
                && $request['AccountReference'] === 'INV-9'
                && $request['CallBackURL'] === 'https://shop.example.test/mpesa/callback/qa';
        });
    }

    public function test_stk_push_is_refused_when_a_production_callback_is_not_public(): void
    {
        $this->mpesaSetting([
            'environment' => 'production',
            'config' => ['callback_url' => 'http://localhost:8090/mpesa/callback/qa'],
        ]);
        Http::fake();

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.stk-push'), ['phone' => '0722988486', 'amount' => 2])
            ->assertStatus(400)
            ->assertJsonPath(
                'error',
                "Safaricom cannot reach this branch's M-Pesa callback URL because it is not HTTPS. Set a public HTTPS Callback URL in Settings → Payments → M-Pesa.",
            );

        Http::assertNothingSent();
        $this->assertDatabaseCount('payment_attempts', 0);
    }

    public function test_sandbox_stk_push_proceeds_with_a_local_callback(): void
    {
        $this->mpesaSetting([
            'config' => ['callback_url' => 'http://localhost:8090/mpesa/callback/qa'],
        ]);
        $this->fakeDaraja();

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.stk-push'), ['phone' => '0722988486', 'amount' => 2])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('checkout_request_id', 'CHK-QA-1')
            ->assertJsonPath(
                'callback_warning',
                'The sandbox callback URL is not HTTPS, so confirmation will be read from Safaricom directly.'
            );

        $this->assertSame('pending', PaymentAttempt::firstOrFail()->status);
    }

    public function test_callback_problem_flags_private_addresses_only(): void
    {
        $setting = $this->mpesaSetting([
            'config' => ['callback_url' => 'https://192.168.1.20/mpesa/callback/x'],
        ]);
        $this->assertSame('uses a private network address', $setting->callbackProblem());

        $setting->update(['config' => ['callback_url' => 'https://shop.example.test/mpesa/callback/x']]);
        $this->assertNull($setting->fresh()->callbackProblem());
    }

    public function test_stk_push_switches_to_buy_goods_for_a_till(): void
    {
        $this->mpesaSetting(['type' => 'till', 'account_number' => null, 'business_number' => '400200']);
        $this->fakeDaraja();

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.stk-push'), ['phone' => '0722988486', 'amount' => 3])
            ->assertOk();

        Http::assertSent(function ($request) {
            if (! str_contains($request->url(), '/mpesa/stkpush/v1/processrequest')) {
                return false;
            }

            return $request['TransactionType'] === 'CustomerBuyGoodsOnline'
                && $request['PartyB'] === '400200'
                && $request['AccountReference'] === 'POS-'.$this->admin->branch_id;
        });

        $this->assertSame('buy_goods', MpesaTransaction::firstOrFail()->transaction_type);
    }

    public function test_stk_push_is_refused_when_mpesa_is_off_at_the_branch(): void
    {
        Http::fake();

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.stk-push'), ['phone' => '0722988486', 'amount' => 2])
            ->assertStatus(400)
            ->assertJsonPath('error', 'M-Pesa is not enabled for this branch. Configure it in Payment Settings.');

        $this->mpesaSetting(['is_active' => false]);

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.stk-push'), ['phone' => '0722988486', 'amount' => 2])
            ->assertStatus(400);

        Http::assertNothingSent();
    }

    public function test_callback_only_completes_the_transaction_behind_its_own_token(): void
    {
        $owner = $this->mpesaSetting();

        $stranger = $this->mpesaSetting([
            'branch_id' => $this->branch->id,
            'business_number' => '600600',
            'account_number' => 'OTHER',
        ]);

        $transaction = MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => '174379',
            'transaction_type' => 'paybill',
            'amount' => 2,
            'status' => 'PENDING',
            'checkout_request_id' => 'CHK-OWNED',
        ]);
        $attempt = PaymentAttempt::create([
            'branch_id' => $this->admin->branch_id,
            'branch_payment_setting_id' => $owner->id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'amount' => 2,
            'currency' => 'KES',
            'status' => 'pending',
            'phone' => '254722988486',
            'checkout_request_id' => 'CHK-OWNED',
        ]);

        $this->postJson('/mpesa/callback/'.$stranger->webhook_token, $this->callbackPayload('CHK-OWNED'))
            ->assertOk();

        $this->assertSame('PENDING', $transaction->fresh()->status, 'A foreign callback must not settle the payment.');
        $this->assertSame('pending', $attempt->fresh()->status);

        $this->postJson('/mpesa/callback/'.$owner->webhook_token, $this->callbackPayload('CHK-OWNED'))
            ->assertOk();

        $settled = $transaction->fresh();
        $this->assertSame('COMPLETED', $settled->status);
        $this->assertSame('QARCP123', $settled->transaction_code);
        $this->assertSame('completed', $attempt->fresh()->status);

        $this->postJson('/mpesa/callback/'.$owner->webhook_token, $this->callbackPayload('CHK-OWNED', 'SECOND'))
            ->assertOk();

        $this->assertSame('QARCP123', $transaction->fresh()->transaction_code, 'A repeated callback is a no-op.');
    }

    public function test_stk_push_refuses_an_amount_with_cents(): void
    {
        $this->mpesaSetting();
        Http::fake();

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.stk-push'), ['phone' => '0722988486', 'amount' => 2.5])
            ->assertStatus(422)
            ->assertJsonPath(
                'error',
                'M-Pesa STK collects whole shillings only. This line is KSh 2.50 — split it so the M-Pesa part is a whole shilling amount, or record the M-Pesa receipt manually.',
            );

        Http::assertNothingSent();
        $this->assertDatabaseCount('payment_attempts', 0);
        $this->assertDatabaseCount('mpesa_transactions', 0);
    }

    public function test_status_asks_daraja_when_the_callback_is_late(): void
    {
        $this->mpesaSetting();
        Http::fake([
            'sandbox.safaricom.co.ke/oauth/*' => Http::response(['access_token' => 'qa-token']),
            'sandbox.safaricom.co.ke/mpesa/stkpushquery/*' => Http::response([
                'ResponseCode' => '0',
                'ResponseDescription' => 'The service request has been accepted successfully',
                'MerchantRequestID' => 'MERCHANT-QA',
                'CheckoutRequestID' => 'CHK-QUERY-OK',
                'ResultCode' => '0',
                'ResultDesc' => 'The service request is processed successfully.',
            ]),
        ]);

        $transaction = MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => '174379',
            'transaction_type' => 'paybill',
            'amount' => 2,
            'status' => 'PENDING',
            'checkout_request_id' => 'CHK-QUERY-OK',
        ]);
        $transaction->forceFill(['created_at' => now()->subSeconds(15)])->save();

        PaymentAttempt::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'amount' => 2,
            'currency' => 'KES',
            'status' => 'pending',
            'phone' => '254722988486',
            'checkout_request_id' => 'CHK-QUERY-OK',
        ]);

        $this->actingAs($this->admin)
            ->getJson(route('mpesa.status', 'CHK-QUERY-OK'))
            ->assertOk()
            ->assertJsonPath('status', 'COMPLETED');

        $this->assertSame('COMPLETED', $transaction->fresh()->status);
        $this->assertSame('completed', PaymentAttempt::firstOrFail()->status);

        Http::assertSent(fn ($request) => str_contains($request->url(), '/mpesa/stkpushquery/v1/query')
            && $request['CheckoutRequestID'] === 'CHK-QUERY-OK'
            && $request['BusinessShortCode'] === '174379');
    }

    public function test_status_marks_a_cancelled_push_as_failed(): void
    {
        $this->mpesaSetting();
        Http::fake([
            'sandbox.safaricom.co.ke/oauth/*' => Http::response(['access_token' => 'qa-token']),
            'sandbox.safaricom.co.ke/mpesa/stkpushquery/*' => Http::response([
                'ResponseCode' => '0',
                'CheckoutRequestID' => 'CHK-QUERY-CANCELLED',
                'ResultCode' => '1032',
                'ResultDesc' => 'Request cancelled by user',
            ]),
        ]);

        $transaction = MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => '174379',
            'transaction_type' => 'paybill',
            'amount' => 2,
            'status' => 'PENDING',
            'checkout_request_id' => 'CHK-QUERY-CANCELLED',
        ]);
        $transaction->forceFill(['created_at' => now()->subSeconds(15)])->save();

        $this->actingAs($this->admin)
            ->getJson(route('mpesa.status', 'CHK-QUERY-CANCELLED'))
            ->assertOk()
            ->assertJsonPath('status', 'FAILED')
            ->assertJsonPath('result_desc', 'Request cancelled by user');

        $this->assertSame('FAILED', $transaction->fresh()->status);
    }

    public function test_status_keeps_a_still_processing_push_pending(): void
    {
        $this->mpesaSetting();
        Http::fake([
            'sandbox.safaricom.co.ke/oauth/*' => Http::response(['access_token' => 'qa-token']),
            'sandbox.safaricom.co.ke/mpesa/stkpushquery/*' => Http::response([
                'errorCode' => '500.001.1001',
                'errorMessage' => 'The transaction is being processed',
            ], 500),
        ]);

        $transaction = MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => '174379',
            'transaction_type' => 'paybill',
            'amount' => 2,
            'status' => 'PENDING',
            'checkout_request_id' => 'CHK-QUERY-WAIT',
        ]);
        $transaction->forceFill(['created_at' => now()->subSeconds(15)])->save();

        $this->actingAs($this->admin)
            ->getJson(route('mpesa.status', 'CHK-QUERY-WAIT'))
            ->assertOk()
            ->assertJsonPath('status', 'PENDING');

        $this->assertSame('PENDING', $transaction->fresh()->status);
    }

    public function test_status_waits_for_the_callback_before_asking_daraja(): void
    {
        $this->mpesaSetting();
        Http::fake();

        MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => '174379',
            'transaction_type' => 'paybill',
            'amount' => 2,
            'status' => 'PENDING',
            'checkout_request_id' => 'CHK-QUERY-FRESH',
        ]);

        $this->actingAs($this->admin)
            ->getJson(route('mpesa.status', 'CHK-QUERY-FRESH'))
            ->assertOk()
            ->assertJsonPath('status', 'PENDING');

        Http::assertNothingSent();
    }

    public function test_status_and_verify_are_scoped_to_the_users_branch(): void
    {
        $this->mpesaSetting();

        MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => '174379',
            'transaction_type' => 'paybill',
            'amount' => 2,
            'status' => 'COMPLETED',
            'transaction_code' => 'QARCP777',
            'checkout_request_id' => 'CHK-SCOPED',
        ]);

        $outsider = User::create([
            'name' => 'QA Outsider',
            'email' => 'qa.outsider@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->branch->id,
        ]);

        $this->actingAs($outsider)
            ->getJson(route('mpesa.status', 'CHK-SCOPED'))
            ->assertOk()
            ->assertJsonPath('status', 'PENDING');

        $this->actingAs($outsider)
            ->postJson(route('mpesa.verify'), ['phone' => '0722988486', 'amount' => 2])
            ->assertNotFound();

        $this->actingAs($this->admin)
            ->getJson(route('mpesa.status', 'CHK-SCOPED'))
            ->assertOk()
            ->assertJsonPath('status', 'COMPLETED')
            ->assertJsonPath('transaction_code', 'QARCP777');

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.verify'), ['phone' => '0722988486', 'amount' => 2])
            ->assertOk()
            ->assertJsonPath('data.transaction_code', 'QARCP777');
    }
}
