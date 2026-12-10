<?php

namespace Tests\Feature\Qa;

use App\Models\BranchPaymentSetting;
use App\Models\CardTransaction;
use App\Models\CustomerDebt;
use App\Models\Invoice;
use App\Models\MpesaTransaction;
use App\Models\Payment;
use App\Models\PaymentAttempt;
use App\Models\PosSale;
use App\Models\Sale;

/**
 * QA: every route money takes — invoice settlement, debt repayment, credit
 * returns and refunds — lands on the same sales ledger and can be traced back.
 */
class MoneyTrailSettlementTest extends QaTestCase
{
    private function invoice(int $quantity = 2, string $arrangement = 'full'): Invoice
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => $arrangement,
            'items' => [
                [
                    'product_id' => $this->productA->id,
                    'quantity' => $quantity,
                    'unit_price' => 100,
                    'price_category' => 'retail',
                ],
            ],
        ])->assertRedirect(route('invoices.index'));

        return Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function postInvoice(Invoice $invoice)
    {
        return $this->actingAs($this->admin)->post(route('invoices.post', $invoice));
    }

    private function ledger(Invoice $invoice): ?Sale
    {
        return Sale::withoutGlobalScopes()
            ->where('source_type', Invoice::class)
            ->where('source_id', $invoice->id)
            ->first();
    }

    public function test_debt_repayment_reaches_the_sales_ledger(): void
    {
        $invoice = $this->invoice(2, 'partial');
        $this->postInvoice($invoice);
        $this->assertNull($this->ledger($invoice->fresh()), 'Nothing is paid at posting, so the ledger has not been written yet.');

        $this->actingAs($this->admin)->post(route('debts.store'), [
            'customer_id' => $this->customer->id,
            'amount' => 200,
            'payment_date' => now()->toDateString(),
            'method' => 'cash',
        ])->assertSessionHas('success');

        $ledger = $this->ledger($invoice->fresh());

        $this->assertNotNull($ledger, 'Repaying the debt must create the invoice ledger.');
        $this->assertEquals(200, (float) $ledger->paid_amount);
        $this->assertSame('paid', $ledger->payment_status);
        $this->assertSame(200.0, (float) $ledger->items()->sum('total_price'));

        $invoice->refresh();
        $this->assertSame('paid', $invoice->payment_status);
        $this->assertEquals(200, (float) $invoice->paid_amount);
    }

    public function test_debt_repayment_can_be_split_across_tenders(): void
    {
        $invoice = $this->invoice(2, 'partial');
        $this->postInvoice($invoice);

        $this->actingAs($this->admin)->post(route('debts.store'), [
            'customer_id' => $this->customer->id,
            'amount' => 200,
            'payment_date' => now()->toDateString(),
            'payments' => [
                ['amount' => 120, 'method' => 'cash'],
                ['amount' => 80, 'method' => 'bank_transfer', 'transaction_ref' => 'BT-QA-1'],
            ],
        ])->assertSessionHas('success');

        $payments = Payment::withoutGlobalScopes()
            ->where('payable_type', \App\Models\DebtRepayment::class)
            ->orderBy('id')
            ->get();

        $this->assertCount(2, $payments, 'Each tender must leave its own payment row.');
        $this->assertEquals(200, (float) $payments->sum('amount'));
        $this->assertSame(['cash', 'bank_transfer'], $payments->pluck('method')->all());

        $debt = CustomerDebt::withoutGlobalScopes()->where('source_id', $invoice->id)->firstOrFail();
        $this->assertSame('cleared', $debt->status);
        $this->assertEquals(0, (float) $debt->balance);
        $this->assertEquals(200, (float) $this->ledger($invoice->fresh())?->paid_amount);
    }

    public function test_unknown_debt_method_is_rejected(): void
    {
        $invoice = $this->invoice(2, 'partial');
        $this->postInvoice($invoice);

        $this->actingAs($this->admin)->post(route('debts.store'), [
            'customer_id' => $this->customer->id,
            'amount' => 200,
            'payment_date' => now()->toDateString(),
            'method' => 'cheque',
        ])->assertSessionHasErrors('method');

        $this->assertEquals(200, (float) CustomerDebt::withoutGlobalScopes()->where('source_id', $invoice->id)->sum('balance'));
        $this->assertSame(0, Payment::withoutGlobalScopes()->count());
    }

    public function test_credit_limit_blocks_putting_the_balance_on_account(): void
    {
        $this->customer->update(['credit_limit' => 100]);

        $invoice = $this->invoice(2, 'partial');
        $this->postInvoice($invoice)->assertSessionHas('error');

        $this->assertSame('draft', $invoice->fresh()->status);
        $this->assertSame(0, CustomerDebt::withoutGlobalScopes()->where('source_id', $invoice->id)->count());
    }

    public function test_void_is_blocked_after_debt_repayment_cash(): void
    {
        $invoice = $this->invoice(2, 'partial');
        $this->postInvoice($invoice);

        $this->actingAs($this->admin)->post(route('debts.store'), [
            'customer_id' => $this->customer->id,
            'amount' => 50,
            'payment_date' => now()->toDateString(),
            'method' => 'cash',
        ])->assertSessionHas('success');

        $this->actingAs($this->admin)
            ->post(route('invoices.void', $invoice->fresh()))
            ->assertSessionHas('error');

        $this->assertSame('posted', $invoice->fresh()->status);
    }

    public function test_confirmed_mpesa_amount_must_match_the_payment(): void
    {
        BranchPaymentSetting::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'mpesa',
            'provider' => 'mpesa',
            'type' => 'till',
            'environment' => 'sandbox',
            'business_number' => '174379',
            'credentials' => [
                'consumer_key' => 'qa-key',
                'consumer_secret' => 'qa-secret',
                'passkey' => 'qa-passkey',
            ],
            'is_active' => true,
        ]);

        $receipt = MpesaTransaction::create([
            'msisdn' => '254722988486',
            'business_shortcode' => '174379',
            'transaction_type' => 'buy_goods',
            'amount' => 100,
            'status' => 'COMPLETED',
            'transaction_code' => 'RCP-SHORT',
            'checkout_request_id' => 'CHK-RCP-SHORT',
        ]);

        $invoice = $this->invoice(2);
        $this->postInvoice($invoice);

        $this->actingAs($this->admin)->post(route('invoices.payment', $invoice->fresh()), [
            'payments' => [[
                'amount' => 200,
                'method' => 'mpesa',
                'transaction_ref' => 'RCP-SHORT',
                'mpesaMode' => 'manual',
                'payment_date' => now()->toDateString(),
            ]],
        ])->assertSessionHas('error');

        $this->assertNull($receipt->fresh()->payment_id, 'A short receipt must not be claimed.');
        $this->assertSame('posted', $invoice->fresh()->status);
        $this->assertEquals(0, (float) $invoice->fresh()->paid_amount);
    }

    public function test_a_manual_reference_cannot_settle_two_payments(): void
    {
        $first = $this->invoice(1);
        $this->postInvoice($first);
        $this->actingAs($this->admin)->post(route('invoices.payment', $first->fresh()), [
            'payments' => [[
                'amount' => 100,
                'method' => 'cash',
                'transaction_ref' => 'DUP-QA-1',
                'payment_date' => now()->toDateString(),
            ]],
        ])->assertSessionHas('success');

        $second = $this->invoice(1);
        $this->postInvoice($second);
        $this->actingAs($this->admin)->post(route('invoices.payment', $second->fresh()), [
            'payments' => [[
                'amount' => 100,
                'method' => 'cash',
                'transaction_ref' => 'DUP-QA-1',
                'payment_date' => now()->toDateString(),
            ]],
        ])->assertSessionHas('error');

        $this->assertEquals(0, (float) $second->fresh()->paid_amount);
        $this->assertSame(1, Payment::withoutGlobalScopes()->where('transaction_ref', 'DUP-QA-1')->count());
    }

    public function test_pos_credit_return_reduces_debt_and_cancel_restores_it(): void
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->customer->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => 2, 'price' => 100, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 200, 'method' => 'credit_limit']],
        ])->assertRedirect();

        $sale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
        $item = $sale->items()->firstOrFail();
        $before = $this->qty($this->productA, $this->warehouse);

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $sale->branch_id,
            'source_type' => 'pos',
            'source_id' => $sale->id,
            'settlement' => 'credit_note',
            'credit_note_number' => 'CN-QA-POS-1',
            'items' => [[
                'product_id' => $item->product_id,
                'item_id' => $item->id,
                'quantity' => 1,
                'disposition' => 'restore',
            ]],
        ])->assertSessionHas('success');

        $return = \App\Models\CustomerReturn::withoutGlobalScopes()->latest('id')->firstOrFail();
        $debt = CustomerDebt::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();

        $this->assertEquals(100, (float) $return->debt_reduced_amount);
        $this->assertEquals(100, (float) $debt->balance);
        $this->assertSame($before + 1, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)
            ->post(route('returns.cancel', $return))
            ->assertSessionHas('success');

        $debt->refresh();
        $this->assertEquals(200, (float) $debt->balance);
        $this->assertSame('active', $debt->status);
        $this->assertSame($before, $this->qty($this->productA, $this->warehouse));
    }

    public function test_debt_repayment_claims_a_confirmed_card_order_only_once(): void
    {
        BranchPaymentSetting::create([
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

        $invoice = $this->invoice(2, 'partial');
        $this->postInvoice($invoice);

        $attempt = PaymentAttempt::create([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'pesapal',
            'amount' => 200,
            'currency' => 'KES',
            'status' => 'pending',
            'reference' => 'CARD-QA-DEBT',
            'checkout_request_id' => 'TRACK-CARD-QA-DEBT',
        ]);

        $payload = [
            'customer_id' => $this->customer->id,
            'amount' => 200,
            'payment_date' => now()->toDateString(),
            'payments' => [[
                'amount' => 200,
                'method' => 'card',
                'gateway' => 'pesapal',
                'transaction_ref' => 'CARD-QA-DEBT',
                'card_auth_code' => 'CARD-QA-DEBT',
            ]],
        ];

        $this->actingAs($this->admin)
            ->post(route('debts.store'), $payload)
            ->assertSessionHas('error');

        $this->assertNull($attempt->fresh()->claimed_at, 'A pending card order must not settle a debt.');
        $this->assertSame(0, Payment::withoutGlobalScopes()->count());

        $attempt->update(['status' => 'completed']);

        $this->actingAs($this->admin)
            ->post(route('debts.store'), $payload)
            ->assertSessionHas('success');

        $this->assertNotNull($attempt->fresh()->claimed_at);

        $payment = Payment::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->assertSame('card', $payment->method);
        $this->assertSame('pesapal', $payment->gateway);
        $this->assertSame('CARD-QA-DEBT', $payment->transaction_ref);
        $this->assertEquals(200, (float) $payment->amount);
        $this->assertEquals(200, (float) $this->ledger($invoice->fresh())?->paid_amount);

        $card = CardTransaction::latest('id')->firstOrFail();
        $this->assertSame('CARD-QA-DEBT', $card->auth_code);
        $this->assertSame($card->id, (int) $payment->method_id);

        $debt = CustomerDebt::withoutGlobalScopes()->where('source_id', $invoice->id)->firstOrFail();
        $this->assertSame('cleared', $debt->status);
        $this->assertEquals(0, (float) $debt->balance);

        $this->actingAs($this->admin)
            ->post(route('debts.store'), $payload)
            ->assertSessionHas('error');

        $this->assertSame(1, Payment::withoutGlobalScopes()->count(), 'A used card order must not settle twice.');
    }
}
