<?php

namespace Tests\Feature\Qa;

use App\Models\BranchPaymentSetting;
use App\Models\CardTransaction;
use App\Models\Invoice;
use App\Models\MpesaTransaction;
use App\Models\Payment;
use App\Models\PaymentAttempt;
use App\Models\PosSale;
use App\Models\Sale;

/**
 * QA: cash, card and M-Pesa all leave an auditable child payment behind, and a
 * confirmed M-Pesa receipt can settle only one document at the branch that
 * received it.
 */
class CheckoutMethodsTest extends QaTestCase
{
    private function mpesaSetting(int $branchId, string $shortcode): BranchPaymentSetting
    {
        return BranchPaymentSetting::create([
            'branch_id' => $branchId,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'type' => 'till',
            'environment' => 'sandbox',
            'business_number' => $shortcode,
            'credentials' => [
                'consumer_key' => 'qa-key',
                'consumer_secret' => 'qa-secret',
                'passkey' => 'qa-passkey',
            ],
            'is_active' => true,
        ]);
    }

    private function confirmedMpesa(string $shortcode, string $receipt, float $amount): MpesaTransaction
    {
        return MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => $shortcode,
            'transaction_type' => 'buy_goods',
            'amount' => $amount,
            'status' => 'COMPLETED',
            'transaction_code' => $receipt,
            'checkout_request_id' => 'CHK-'.$receipt,
        ]);
    }

    private function posPayload(array $payments): array
    {
        return [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [['id' => $this->productA->id, 'qty' => 2, 'price' => 100, 'priceType' => 'retail']],
            'payments' => $payments,
        ];
    }

    public function test_card_payment_is_recorded_at_pos_and_on_invoices(): void
    {
        BranchPaymentSetting::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'card',
            'environment' => 'sandbox',
            'config' => ['auth_mode' => 'simulated'],
            'is_active' => true,
        ]);

        $this->actingAs($this->admin)->post(route('pos.store'), $this->posPayload([[
            'amount' => 200,
            'method' => 'card',
            'card_type' => 'Visa',
            'card_last_four' => '4242',
            'card_auth_code' => 'TEST-AB12',
        ]]))->assertRedirect();

        $sale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();
        $this->assertSame('paid', $ledger->payment_status);
        $this->assertEquals(200, (float) $ledger->paid_amount);

        $card = CardTransaction::latest('id')->firstOrFail();
        $this->assertSame('Visa', $card->card_type);
        $this->assertSame('4242', $card->last_four);
        $this->assertSame('TEST-AB12', $card->auth_code);

        $payment = Payment::latest('id')->firstOrFail();
        $this->assertSame('card', $payment->method);
        $this->assertSame((new CardTransaction)->getMorphClass(), $payment->method_type);
        $this->assertSame($card->id, (int) $payment->method_id);

        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 1, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect();

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));

        $this->actingAs($this->admin)->post(route('invoices.payment', $invoice->fresh()), [
            'payments' => [[
                'amount' => 100,
                'method' => 'card',
                'card_type' => 'Mastercard',
                'card_last_four' => '9911',
                'card_auth_code' => 'TEST-CD34',
                'payment_date' => now()->toDateString(),
            ]],
        ])->assertRedirect();

        $this->assertSame('paid', $invoice->fresh()->payment_status);

        $invoiceCard = CardTransaction::latest('id')->firstOrFail();
        $this->assertSame('Mastercard', $invoiceCard->card_type);
        $this->assertSame('9911', $invoiceCard->last_four);
        $this->assertSame('TEST-CD34', $invoiceCard->auth_code);
    }

    public function test_a_confirmed_mpesa_receipt_settles_only_its_own_branch_once(): void
    {
        $this->mpesaSetting($this->admin->branch_id, '174379');
        $this->mpesaSetting($this->branch->id, '600600');

        $foreign = $this->confirmedMpesa('600600', 'RCP-FOREIGN', 200);

        $this->actingAs($this->admin)->post(route('pos.store'), $this->posPayload([[
            'amount' => 200,
            'method' => 'mpesa',
            'transaction_ref' => 'RCP-FOREIGN',
            'mpesaMode' => 'manual',
        ]]))->assertSessionHas('error');

        $this->assertNull($foreign->fresh()->payment_id, 'Another branch cannot claim this receipt.');
        $this->assertSame(0, PosSale::withoutGlobalScopes()->count());

        $own = $this->confirmedMpesa('174379', 'RCP-OWN', 200);

        $this->actingAs($this->admin)->post(route('pos.store'), $this->posPayload([[
            'amount' => 200,
            'method' => 'mpesa',
            'transaction_ref' => 'RCP-OWN',
            'mpesaMode' => 'manual',
        ]]))->assertRedirect();

        $this->assertNotNull($own->fresh()->payment_id);
        $this->assertTrue($own->fresh()->payment()->exists(), 'Claimed transaction must expose its payment.');

        $payment = Payment::latest('id')->firstOrFail();
        $this->assertSame((new MpesaTransaction)->getMorphClass(), $payment->method_type);
        $this->assertSame($own->id, (int) $payment->method_id);

        $this->actingAs($this->admin)->post(route('pos.store'), $this->posPayload([[
            'amount' => 200,
            'method' => 'mpesa',
            'transaction_ref' => 'RCP-OWN',
            'mpesaMode' => 'manual',
        ]]))->assertSessionHas('error');

        $this->assertSame(1, PosSale::withoutGlobalScopes()->count(), 'The second sale must roll back.');
    }

    public function test_a_switched_off_method_is_rejected_on_the_server(): void
    {
        BranchPaymentSetting::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'card',
            'environment' => 'sandbox',
            'config' => ['auth_mode' => 'simulated'],
            'is_active' => false,
        ]);

        $this->actingAs($this->admin)->post(route('pos.store'), $this->posPayload([[
            'amount' => 200,
            'method' => 'card',
            'card_type' => 'Visa',
            'card_last_four' => '4242',
            'card_auth_code' => 'TEST-OFF',
        ]]))->assertSessionHas('error');

        $this->assertSame(0, PosSale::withoutGlobalScopes()->count());
        $this->assertSame(0, CardTransaction::count());

        BranchPaymentSetting::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'cash',
            'provider' => 'cash',
            'environment' => 'live',
            'is_active' => false,
        ]);

        $this->actingAs($this->admin)->post(route('pos.store'), $this->posPayload([[
            'amount' => 200,
            'method' => 'cash',
        ]]))->assertSessionHas('error');

        $this->assertSame(0, PosSale::withoutGlobalScopes()->count());
    }

    public function test_debt_repayment_claims_a_confirmed_mpesa_receipt(): void
    {
        $this->mpesaSetting($this->admin->branch_id, '174379');

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->customer->id,
            'status' => 'completed',
            'cart' => [['id' => $this->productA->id, 'qty' => 2, 'price' => 100, 'priceType' => 'retail']],
            'payments' => [['amount' => 200, 'method' => 'credit_limit']],
        ])->assertRedirect();

        $this->assertSame(200.0, (float) $this->customer->debts()->where('status', 'active')->sum('balance'));

        $transaction = $this->confirmedMpesa('174379', 'RCP-DEBT', 200);

        $this->actingAs($this->admin)->post(route('debts.store'), [
            'customer_id' => $this->customer->id,
            'amount' => 200,
            'payment_date' => now()->toDateString(),
            'method' => 'mpesa',
            'transaction_ref' => 'RCP-DEBT',
        ])->assertSessionHas('success');

        $this->assertNotNull($transaction->fresh()->payment_id);

        $payment = Payment::latest('id')->firstOrFail();
        $this->assertSame((new MpesaTransaction)->getMorphClass(), $payment->method_type);
        $this->assertSame($transaction->id, (int) $payment->method_id);
        $this->assertSame('mpesa', $payment->method);

        $this->assertSame(0.0, (float) $this->customer->debts()->where('status', 'active')->sum('balance'));
    }

    private function pesapalSetting(): BranchPaymentSetting
    {
        return BranchPaymentSetting::create([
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
        ]);
    }

    private function confirmedCardOrder(string $reference, float $amount): PaymentAttempt
    {
        return PaymentAttempt::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'pesapal',
            'amount' => $amount,
            'currency' => 'KES',
            'status' => 'completed',
            'reference' => $reference,
            'checkout_request_id' => 'TRACK-'.$reference,
        ]);
    }

    public function test_pos_sale_can_be_split_between_cash_and_a_confirmed_card_order(): void
    {
        $this->pesapalSetting();
        $attempt = $this->confirmedCardOrder('CARD-QA-SPLIT-POS', 120);

        $this->actingAs($this->admin)->post(route('pos.store'), $this->posPayload([
            ['amount' => 80, 'method' => 'cash'],
            [
                'amount' => 120,
                'method' => 'card',
                'gateway' => 'pesapal',
                'transaction_ref' => 'CARD-QA-SPLIT-POS',
                'card_auth_code' => 'CARD-QA-SPLIT-POS',
            ],
        ]))->assertRedirect();

        $this->assertNotNull($attempt->fresh()->claimed_at, 'The confirmed card order must be claimed by the split.');

        $sale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();
        $this->assertSame('paid', $ledger->payment_status);
        $this->assertEquals(200, (float) $ledger->paid_amount);

        $payments = Payment::withoutGlobalScopes()->orderBy('id')->get();
        $this->assertCount(2, $payments, 'Each tender must leave its own payment row.');
        $this->assertSame(['cash', 'card'], $payments->pluck('method')->all());
        $this->assertEquals(200, (float) $payments->sum('amount'));

        $cardPayment = $payments->firstWhere('method', 'card');
        $this->assertSame('pesapal', $cardPayment->gateway);
        $this->assertSame('CARD-QA-SPLIT-POS', $cardPayment->transaction_ref);

        $card = CardTransaction::latest('id')->firstOrFail();
        $this->assertSame('CARD-QA-SPLIT-POS', $card->auth_code);
        $this->assertSame($card->id, (int) $cardPayment->method_id);
    }

    public function test_invoice_can_be_split_between_cash_and_a_confirmed_card_order(): void
    {
        $this->pesapalSetting();
        $attempt = $this->confirmedCardOrder('CARD-QA-SPLIT-INV', 120);

        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 2, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect();

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));

        $this->actingAs($this->admin)->post(route('invoices.payment', $invoice->fresh()), [
            'payments' => [
                ['amount' => 80, 'method' => 'cash', 'payment_date' => now()->toDateString()],
                [
                    'amount' => 120,
                    'method' => 'card',
                    'gateway' => 'pesapal',
                    'transaction_ref' => 'CARD-QA-SPLIT-INV',
                    'card_auth_code' => 'CARD-QA-SPLIT-INV',
                    'payment_date' => now()->toDateString(),
                ],
            ],
        ])->assertSessionHas('success');

        $invoice->refresh();
        $this->assertSame('paid', $invoice->payment_status);
        $this->assertEquals(200, (float) $invoice->paid_amount);
        $this->assertNotNull($attempt->fresh()->claimed_at);

        $payments = Payment::withoutGlobalScopes()
            ->where('payable_type', Invoice::class)
            ->where('payable_id', $invoice->id)
            ->orderBy('id')
            ->get();
        $this->assertCount(2, $payments);
        $this->assertSame(['cash', 'card'], $payments->pluck('method')->all());
        $this->assertEquals(200, (float) $payments->sum('amount'));

        $this->assertSame(1, CardTransaction::count());
    }
}
