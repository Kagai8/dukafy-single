<?php

namespace Tests\Feature\Qa;

use App\Models\BranchPaymentSetting;
use App\Models\MpesaTransaction;
use App\Models\PaymentAttempt;

/**
 * QA: Daraja callback authenticity, validation and idempotency.
 */
class MpesaCallbackTest extends QaTestCase
{
    private BranchPaymentSetting $setting;

    private MpesaTransaction $transaction;

    private PaymentAttempt $attempt;

    private const CHECKOUT = 'ws_CO_QA123456';

    protected function setUp(): void
    {
        parent::setUp();

        $this->setting = BranchPaymentSetting::create([
            'branch_id' => $this->warehouse->id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'type' => 'till',
            'environment' => 'production',
            'business_number' => '4123456',
            'is_active' => true,
        ]);

        $this->transaction = MpesaTransaction::create([
            'msisdn' => '254712345678',
            'business_shortcode' => '4123456',
            'transaction_type' => 'buy_goods',
            'amount' => 100,
            'status' => 'PENDING',
            'checkout_request_id' => self::CHECKOUT,
        ]);

        $this->attempt = PaymentAttempt::create([
            'branch_id' => $this->warehouse->id,
            'branch_payment_setting_id' => $this->setting->id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'amount' => 100,
            'currency' => 'KES',
            'status' => 'pending',
            'phone' => '254712345678',
            'checkout_request_id' => self::CHECKOUT,
            'user_id' => $this->admin->id,
        ]);
    }

    private function payload(bool $success = true, array $metadata = []): array
    {
        return [
            'Body' => [
                'stkCallback' => [
                    'MerchantRequestID' => 'MR-QA-1',
                    'CheckoutRequestID' => self::CHECKOUT,
                    'ResultCode' => $success ? 0 : 1032,
                    'ResultDesc' => $success ? 'The service request is processed successfully.' : 'Request cancelled by user',
                    'CallbackMetadata' => [
                        'Item' => $metadata ?: [
                            ['Name' => 'Amount', 'Value' => 100],
                            ['Name' => 'MpesaReceiptNumber', 'Value' => 'QK12ABC34D'],
                            ['Name' => 'PhoneNumber', 'Value' => 254712345678],
                        ],
                    ],
                ],
            ],
        ];
    }

    private function tokenUrl(?string $token = null): string
    {
        return $token === null ? '/mpesa/callback' : '/mpesa/callback/'.$token;
    }

    public function test_tokenless_callback_is_rejected_in_production(): void
    {
        $this->postJson($this->tokenUrl(), $this->payload())->assertStatus(401);

        $this->assertSame('PENDING', $this->transaction->fresh()->status);
        $this->assertSame('pending', $this->attempt->fresh()->status);
    }

    public function test_unknown_token_is_rejected(): void
    {
        $this->postJson($this->tokenUrl('not-a-real-token'), $this->payload())->assertStatus(401);

        $this->assertSame('PENDING', $this->transaction->fresh()->status);
    }

    public function test_tokenised_success_callback_completes_the_attempt(): void
    {
        $this->postJson($this->tokenUrl($this->setting->webhook_token), $this->payload())
            ->assertOk()
            ->assertJson(['ResultCode' => 0]);

        $transaction = $this->transaction->fresh();
        $this->assertSame('COMPLETED', $transaction->status);
        $this->assertSame('QK12ABC34D', $transaction->transaction_code);
        $this->assertSame('completed', $this->attempt->fresh()->status);
    }

    public function test_cancelled_callback_marks_both_records_failed(): void
    {
        $this->postJson($this->tokenUrl($this->setting->webhook_token), $this->payload(false, []))
            ->assertOk();

        $this->assertSame('FAILED', $this->transaction->fresh()->status);
        $this->assertSame('failed', $this->attempt->fresh()->status);
    }

    public function test_amount_mismatch_is_rejected_without_changing_state(): void
    {
        $metadata = [
            ['Name' => 'Amount', 'Value' => 10],
            ['Name' => 'MpesaReceiptNumber', 'Value' => 'QK12ABC34D'],
            ['Name' => 'PhoneNumber', 'Value' => 254712345678],
        ];

        $this->postJson($this->tokenUrl($this->setting->webhook_token), $this->payload(true, $metadata))
            ->assertStatus(200)
            ->assertJson(['ResultCode' => 1]);

        $this->assertSame('PENDING', $this->transaction->fresh()->status);
        $this->assertSame('pending', $this->attempt->fresh()->status);
    }

    public function test_phone_mismatch_is_rejected_without_changing_state(): void
    {
        $metadata = [
            ['Name' => 'Amount', 'Value' => 100],
            ['Name' => 'MpesaReceiptNumber', 'Value' => 'QK12ABC34D'],
            ['Name' => 'PhoneNumber', 'Value' => 254799999999],
        ];

        $this->postJson($this->tokenUrl($this->setting->webhook_token), $this->payload(true, $metadata))
            ->assertStatus(200)
            ->assertJson(['ResultCode' => 1]);

        $this->assertSame('PENDING', $this->transaction->fresh()->status);
    }

    public function test_success_without_receipt_is_rejected(): void
    {
        $metadata = [
            ['Name' => 'Amount', 'Value' => 100],
            ['Name' => 'PhoneNumber', 'Value' => 254712345678],
        ];

        $this->postJson($this->tokenUrl($this->setting->webhook_token), $this->payload(true, $metadata))
            ->assertStatus(200)
            ->assertJson(['ResultCode' => 1]);

        $this->assertSame('PENDING', $this->transaction->fresh()->status);
    }

    public function test_shortcode_mismatch_is_rejected(): void
    {
        $payload = $this->payload();
        $payload['Body']['stkCallback']['BusinessShortCode'] = '9999999';

        $this->postJson($this->tokenUrl($this->setting->webhook_token), $payload)
            ->assertJson(['ResultCode' => 1]);

        $this->assertSame('PENDING', $this->transaction->fresh()->status);
    }

    public function test_replayed_callback_does_not_overwrite_the_receipt(): void
    {
        $this->postJson($this->tokenUrl($this->setting->webhook_token), $this->payload())->assertOk();

        $metadata = [
            ['Name' => 'Amount', 'Value' => 100],
            ['Name' => 'MpesaReceiptNumber', 'Value' => 'DIFFERENT99'],
            ['Name' => 'PhoneNumber', 'Value' => 254712345678],
        ];

        $this->postJson($this->tokenUrl($this->setting->webhook_token), $this->payload(true, $metadata))
            ->assertOk()
            ->assertJson(['ResultDesc' => 'Already processed']);

        $this->assertSame('QK12ABC34D', $this->transaction->fresh()->transaction_code);
    }

    public function test_verify_by_receipt_code_finds_and_then_blocks_reuse(): void
    {
        $this->transaction->update(['status' => 'COMPLETED', 'transaction_code' => 'QK12ABC34D']);

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.verify'), [
                'phone' => '0712345678',
                'amount' => 100,
                'transaction_code' => 'QK12ABC34D',
            ])
            ->assertOk()
            ->assertJson(['success' => true]);

        $this->transaction->update(['payment_id' => 999]);

        $this->actingAs($this->admin)
            ->postJson(route('mpesa.verify'), [
                'phone' => '0712345678',
                'amount' => 100,
                'transaction_code' => 'QK12ABC34D',
            ])
            ->assertStatus(409);
    }

    public function test_verify_rejects_a_truncated_phone_without_a_code(): void
    {
        $this->actingAs($this->admin)
            ->postJson(route('mpesa.verify'), ['phone' => '0712', 'amount' => 100])
            ->assertStatus(422);
    }
}
