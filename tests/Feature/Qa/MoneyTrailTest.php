<?php

namespace Tests\Feature\Qa;

use App\Models\CustomerDebt;
use App\Models\DebtAllocation;
use App\Models\DebtRepayment;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\PaymentToCustomer;
use App\Models\PosSale;
use App\Models\Sale;
use App\Support\MoneyTrail;

/**
 * QA: the money trail — what settled, what was cash, and what may go back out.
 */
class MoneyTrailTest extends QaTestCase
{
    private function sell(int $qty, float $price, array $payments, int $customerId = 0): PosSale
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $customerId ?: $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => $qty, 'price' => $price, 'priceType' => 'retail'],
            ],
            'payments' => $payments,
        ])->assertRedirect();

        return PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function createInvoice(int $quantity = 2, string $arrangement = 'full'): Invoice
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => $arrangement,
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => $quantity, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('invoices.index'));

        return Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function pay(Invoice $invoice, float $amount, string $method = 'cash'): void
    {
        $this->actingAs($this->admin)->post(route('invoices.payment', $invoice), [
            'payments' => [[
                'amount' => $amount,
                'method' => $method,
                'payment_date' => now()->toDateString(),
            ]],
        ]);
    }

    public function test_pos_underpayment_is_rejected_and_persists_nothing(): void
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [['id' => $this->productA->id, 'qty' => 2, 'price' => 100]],
            'payments' => [['amount' => 150, 'method' => 'cash']],
        ])->assertSessionHas('error');

        $this->assertSame(0, PosSale::withoutGlobalScopes()->count());
        $this->assertSame(0, Payment::withoutGlobalScopes()->count());
    }

    public function test_pos_overpayment_caps_settled_amount_and_records_change(): void
    {
        $sale = $this->sell(1, 100, [['amount' => 150, 'method' => 'cash']]);

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();

        $this->assertEquals(100, (float) $ledger->paid_amount);
        $this->assertSame('paid', $ledger->payment_status);
        $this->assertEquals(150, (float) $sale->tendered_amount);
        $this->assertEquals(50, (float) $sale->change_amount);

        $payment = Payment::withoutGlobalScopes()->where('payable_id', $sale->id)->firstOrFail();
        $this->assertEquals(100, (float) $payment->amount, 'Only the settling amount is paid; the rest is change.');

        $change = PaymentToCustomer::withoutGlobalScopes()->where('pos_sale_id', $sale->id)->where('type', 'change')->first();
        $this->assertNotNull($change);
        $this->assertEquals(50, (float) $change->amount);
        $this->assertEquals(50, MoneyTrail::refundableCash($sale), 'Change already handed back is not refundable again.');
    }

    public function test_pos_credit_sale_creates_debt_and_moves_no_cash(): void
    {
        $sale = $this->sell(2, 100, [['amount' => 200, 'method' => 'credit_limit']], $this->customer->id);

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();
        $this->assertEquals(200, (float) $ledger->paid_amount);
        $this->assertSame('paid', $ledger->payment_status);

        $debt = CustomerDebt::withoutGlobalScopes()
            ->where('source_id', $sale->id)
            ->where('status', 'active')
            ->firstOrFail();
        $this->assertEquals(200, (float) $debt->balance);

        $credit = Payment::withoutGlobalScopes()->where('payable_id', $sale->id)->where('method', 'credit_limit')->firstOrFail();
        $this->assertEquals(200, (float) $credit->amount);
        $this->assertEquals(0, MoneyTrail::refundableCash($sale), 'Credit settlement is not refundable cash.');
    }

    public function test_void_is_blocked_once_cash_has_been_taken(): void
    {
        $invoice = $this->createInvoice(2);
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));
        $this->pay($invoice->fresh(), 200);

        $this->actingAs($this->admin)
            ->post(route('invoices.void', $invoice->fresh()))
            ->assertSessionHas('error');

        $this->assertSame('posted', $invoice->fresh()->status);
    }

    public function test_invoice_refund_returns_the_cash_backed_amount(): void
    {
        $invoice = $this->createInvoice(2);
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));
        $this->pay($invoice->fresh(), 200);

        $this->actingAs($this->admin)
            ->post(route('invoices.refund', $invoice->fresh()))
            ->assertSessionHas('success');

        $invoice->refresh();
        $this->assertSame('refunded', $invoice->status);
        $this->assertEquals(0, (float) $invoice->paid_amount);

        $refund = PaymentToCustomer::withoutGlobalScopes()
            ->where('invoice_id', $invoice->id)
            ->where('type', 'refund')
            ->firstOrFail();
        $this->assertEquals(200, (float) $refund->amount);
    }

    public function test_credit_settled_invoice_cannot_be_cashed_out(): void
    {
        $invoice = $this->createInvoice(2);
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));
        $this->pay($invoice->fresh(), 200, 'credit_limit');

        $this->assertSame('paid', $invoice->fresh()->payment_status);

        $this->actingAs($this->admin)
            ->post(route('invoices.refund', $invoice->fresh()))
            ->assertSessionHas('error');

        $this->assertSame('posted', $invoice->fresh()->status);
    }

    public function test_unpaid_invoice_return_cannot_be_refunded_in_cash(): void
    {
        $invoice = $this->createInvoice(2);
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));
        $invoice->refresh();
        $item = $invoice->items()->firstOrFail();
        $before = $this->qty($this->productA, $this->warehouse);

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $invoice->branch_id,
            'source_type' => 'invoice',
            'source_id' => $invoice->id,
            'settlement' => 'refund',
            'refund_method' => 'cash',
            'items' => [
                [
                    'product_id' => $item->product_id,
                    'item_id' => $item->id,
                    'quantity' => 1,
                    'disposition' => 'restore',
                ],
            ],
        ])->assertSessionHasErrors();

        $this->assertSame($before, $this->qty($this->productA, $this->warehouse), 'A rejected refund must not restock.');
        $this->assertSame(0, PaymentToCustomer::withoutGlobalScopes()->where('type', 'refund')->count());
    }

    public function test_partial_arrangement_puts_the_balance_on_account_at_posting(): void
    {
        $invoice = $this->createInvoice(2, 'partial');
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));

        $debt = CustomerDebt::withoutGlobalScopes()
            ->where('source_type', Invoice::class)
            ->where('source_id', $invoice->id)
            ->firstOrFail();

        $this->assertSame('active', $debt->status);
        $this->assertEquals(200, (float) $debt->balance);
        $this->assertEquals($invoice->branch_id, $debt->branch_id);
    }

    public function test_debt_repayment_settles_the_debt_and_the_invoice(): void
    {
        $invoice = $this->createInvoice(2, 'partial');
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));

        $this->actingAs($this->admin)->post(route('debts.store'), [
            'customer_id' => $this->customer->id,
            'amount' => 200,
            'payment_date' => now()->toDateString(),
            'method' => 'cash',
        ])->assertSessionHas('success');

        $debt = CustomerDebt::withoutGlobalScopes()->where('source_id', $invoice->id)->firstOrFail();
        $this->assertSame('cleared', $debt->status);
        $this->assertEquals(0, (float) $debt->balance);
        $this->assertNotNull($debt->settled_at);

        $invoice->refresh();
        $this->assertEquals(200, (float) $invoice->paid_amount);
        $this->assertSame('paid', $invoice->payment_status);

        $repayment = DebtRepayment::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->assertEquals(200, (float) $repayment->amount_paid);

        $allocation = DebtAllocation::withoutGlobalScopes()->where('debt_repayment_id', $repayment->id)->firstOrFail();
        $this->assertEquals(200, (float) $allocation->amount);

        $ledger = Sale::withoutGlobalScopes()->where('source_id', $invoice->id)->where('source_type', Invoice::class)->first();
        if ($ledger) {
            $this->assertEquals(200, (float) $ledger->paid_amount);
        }
    }

    public function test_debt_repayment_overpayment_returns_change(): void
    {
        $invoice = $this->createInvoice(2, 'partial');
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));

        $this->actingAs($this->admin)->post(route('debts.store'), [
            'customer_id' => $this->customer->id,
            'amount' => 250,
            'payment_date' => now()->toDateString(),
            'method' => 'cash',
        ])->assertSessionHas('success');

        $repayment = DebtRepayment::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->assertEquals(200, (float) $repayment->amount_paid, 'Only what settled debt is counted as paid.');

        $change = PaymentToCustomer::withoutGlobalScopes()
            ->where('customer_id', $this->customer->id)
            ->where('type', 'change')
            ->firstOrFail();
        $this->assertEquals(50, (float) $change->amount);
    }

    public function test_financial_payments_tab_runs_with_net_amounts(): void
    {
        $invoice = $this->createInvoice(1);
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));
        $this->pay($invoice->fresh(), 150); // 100 settles, 50 change

        $permission = \Spatie\Permission\Models\Permission::firstOrCreate(['name' => 'access-financial-reports']);
        $this->admin->givePermissionTo($permission);
        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();

        $this->actingAs($this->admin)
            ->get(route('financial-reports.index', ['tab' => 'payments']))
            ->assertOk();
    }
}
