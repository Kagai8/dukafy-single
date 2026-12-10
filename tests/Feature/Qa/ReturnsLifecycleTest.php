<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\CustomerReturn;
use App\Models\CustomerReturnItem;
use App\Models\Invoice;
use App\Models\PaymentToCustomer;
use App\Models\PosSale;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\Sale;
use App\Models\SupplierReturn;
use App\Models\User;
use App\Models\WarehouseLocation;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: goods coming back from customers (invoice, POS receipt, walk-in) and
 * going out to suppliers (against a received PO or standalone).
 */
class ReturnsLifecycleTest extends QaTestCase
{
    private function postInvoice(int $quantity = 4): Invoice
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                [
                    'product_id' => $this->productA->id,
                    'quantity' => $quantity,
                    'unit_price' => 100,
                    'price_category' => 'retail',
                ],
            ],
        ])->assertRedirect(route('invoices.index'));

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice))->assertRedirect();

        return $invoice->fresh();
    }

    /**
     * Cash refunds are only possible against money that actually came in.
     */
    private function payInvoice(Invoice $invoice, ?float $amount = null): void
    {
        $this->actingAs($this->admin)->post(route('invoices.payment', $invoice), [
            'payments' => [
                [
                    'amount' => $amount ?? (float) $invoice->total_amount,
                    'method' => 'cash',
                    'payment_date' => now()->toDateString(),
                ],
            ],
        ])->assertSessionHas('success');
    }

    private function invoiceReturn(Invoice $invoice, int $quantity, string $disposition = 'restore')
    {
        $item = $invoice->items()->firstOrFail();

        return $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $invoice->branch_id,
            'source_type' => 'invoice',
            'source_id' => $invoice->id,
            'settlement' => 'refund',
            'refund_method' => 'cash',
            'items' => [
                [
                    'product_id' => $item->product_id,
                    'item_id' => $item->id,
                    'quantity' => $quantity,
                    'disposition' => $disposition,
                ],
            ],
        ]);
    }

    private function sellAtPos(int $quantity = 3): PosSale
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => $quantity, 'price' => 100, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => $quantity * 100, 'method' => 'cash']],
        ])->assertRedirect();

        return PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function receivedPo(int $received = 6): PurchaseOrderItem
    {
        $order = PurchaseOrder::create([
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'user_id' => $this->admin->id,
            'po_number' => 'PO-QA-'.now()->format('YmdHis'),
            'order_date' => now()->toDateString(),
            'status' => PurchaseOrder::STATUS_RECEIVED,
            'total_amount' => $received * 60,
            'requested_by_id' => $this->admin->id,
        ]);

        return PurchaseOrderItem::create([
            'purchase_order_id' => $order->id,
            'product_id' => $this->productA->id,
            'quantity_ordered' => $received,
            'quantity_received' => $received,
            'unit_cost' => 60,
            'total_cost' => $received * 60,
        ]);
    }

    private function standaloneSupplierReturn(int $quantity = 2)
    {
        return $this->actingAs($this->admin)->post(route('supplier-returns.store'), [
            'branch_id' => $this->warehouse->id,
            'supplier_id' => $this->supplier->id,
            'items' => [
                [
                    'product_id' => $this->productA->id,
                    'quantity' => $quantity,
                    'unit_cost' => 60,
                ],
            ],
        ]);
    }

    public function test_customer_returns_register_renders(): void
    {
        $this->actingAs($this->admin)
            ->get(route('returns.index'))
            ->assertOk();
    }

    public function test_supplier_returns_register_renders(): void
    {
        $this->actingAs($this->admin)
            ->get(route('supplier-returns.index'))
            ->assertOk();
    }

    public function test_invoice_return_restocks_and_records_refund(): void
    {
        $invoice = $this->postInvoice(4); // sold 4, stock 100 -> 96
        $this->payInvoice($invoice);
        $before = $this->qty($this->productA, $this->warehouse);

        $this->invoiceReturn($invoice, 2)->assertSessionHas('success');

        $return = CustomerReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertStringStartsWith('CR-', $return->return_number);
        $this->assertSame($before + 2, $this->qty($this->productA, $this->warehouse), 'Restocked lines must come back in.');
        $this->assertEquals(200, (float) $return->refunded_amount);

        $refund = PaymentToCustomer::withoutGlobalScopes()->where('invoice_id', $invoice->id)->first();
        $this->assertNotNull($refund);
        $this->assertSame('refund', $refund->type);
        $this->assertEquals(200, (float) $refund->amount);

        $this->assertSame('posted', $invoice->fresh()->status, 'A partial return must leave the invoice posted.');
    }

    public function test_full_invoice_return_closes_the_invoice(): void
    {
        $invoice = $this->postInvoice(2);

        $this->actingAs($this->admin)->post(route('invoices.payment', $invoice), [
            'payments' => [
                ['amount' => 200, 'method' => 'cash', 'payment_date' => now()->toDateString()],
            ],
        ])->assertSessionHas('success');

        $this->invoiceReturn($invoice, 2)->assertSessionHas('success');

        $this->assertSame('refunded', $invoice->fresh()->status);
        $this->assertNotNull($invoice->fresh()->refunded_by);

        $sale = Sale::withoutGlobalScopes()
            ->where('source_type', Invoice::class)
            ->where('source_id', $invoice->id)
            ->first();
        $this->assertSame('returned', $sale?->status);
    }

    public function test_damaged_return_is_not_restocked(): void
    {
        $invoice = $this->postInvoice(3);
        $this->payInvoice($invoice);
        $before = $this->qty($this->productA, $this->warehouse);

        $this->invoiceReturn($invoice, 1, 'damaged')->assertSessionHas('success');

        $return = CustomerReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertSame($before, $this->qty($this->productA, $this->warehouse), 'Damaged goods must not re-enter stock.');
        $this->assertSame(1, (int) $return->items()->sum('quantity'));
    }

    public function test_damaged_return_is_routed_to_the_quarantine_bin(): void
    {
        $this->warehouse->update([
            'warehouse_pack' => 'advanced',
            'warehouse_features' => Branch::warehousePackFeatures('advanced'),
        ]);

        $bin = WarehouseLocation::create([
            'branch_id' => $this->warehouse->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => 'Q-01',
            'name' => 'Quarantine',
            'is_quarantine' => true,
        ]);

        $invoice = $this->postInvoice(2);
        $this->payInvoice($invoice);
        $before = $this->qty($this->productA, $this->warehouse);

        $this->invoiceReturn($invoice, 1, 'damaged')
            ->assertSessionHas('success', fn (string $message) => str_contains($message, 'Q-01'));

        $item = CustomerReturnItem::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertSame($bin->id, (int) $item->warehouse_location_id);
        $this->assertSame($before, $this->qty($this->productA, $this->warehouse), 'Quarantine records where damaged goods sit; it does not add sellable stock.');

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=locations&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('locations.bins.0.code', 'Q-01')
                ->where('locations.bins.0.is_quarantine', true)
                ->where('locations.bins.0.quarantine_units', 1)
                ->where('locations.summary.quarantine_units', 1)
            );

        $this->actingAs($this->admin)
            ->post('/warehousing/putaway', [
                'branch_id' => $this->warehouse->id,
                'warehouse_location_id' => $bin->id,
                'product_id' => $this->productA->id,
                'quantity' => 1,
            ])
            ->assertSessionHasErrors('warehouse_location_id');
    }

    public function test_cancelling_a_return_reverses_stock_and_refund(): void
    {
        $invoice = $this->postInvoice(4);
        $this->payInvoice($invoice);
        $afterSale = $this->qty($this->productA, $this->warehouse);

        $this->invoiceReturn($invoice, 2)->assertSessionHas('success');
        $return = CustomerReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertSame($afterSale + 2, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)
            ->post(route('returns.cancel', $return))
            ->assertSessionHas('success');

        $this->assertSame('cancelled', $return->fresh()->status);
        $this->assertSame($afterSale, $this->qty($this->productA, $this->warehouse), 'Cancelling must pull the restocked units back out.');

        $reversal = PaymentToCustomer::withoutGlobalScopes()
            ->where('invoice_id', $invoice->id)
            ->where('amount', -200)
            ->first();
        $this->assertNotNull($reversal, 'The refund must be reversed with a negative entry.');
    }

    public function test_cannot_return_more_than_was_sold(): void
    {
        $invoice = $this->postInvoice(2);

        $this->invoiceReturn($invoice, 5)->assertSessionHasErrors('items');
    }

    public function test_walk_in_return_is_blocked_when_branch_does_not_sell_to_customers(): void
    {
        $this->warehouse->update(['sells_to_customers' => false]);

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $this->warehouse->id,
            'settlement' => 'credit_note',
            'credit_note_number' => 'CN-QA-1',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 1, 'unit_price' => 100, 'disposition' => 'restore'],
            ],
        ])->assertSessionHasErrors('branch_id');

        $this->assertSame(0, CustomerReturn::withoutGlobalScopes()->count());
    }

    public function test_invoice_void_is_blocked_while_returns_exist(): void
    {
        $invoice = $this->postInvoice(3);
        $this->payInvoice($invoice);
        $this->invoiceReturn($invoice, 1)->assertSessionHas('success');

        $this->actingAs($this->admin)
            ->post(route('invoices.void', $invoice->fresh()))
            ->assertSessionHas('error');

        $this->assertSame('posted', $invoice->fresh()->status);
    }

    public function test_pos_receipt_return_restocks_the_branch(): void
    {
        $sale = $this->sellAtPos(3);
        $before = $this->qty($this->productA, $this->warehouse);
        $item = $sale->items()->firstOrFail();

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $sale->branch_id,
            'source_type' => 'pos',
            'source_id' => $sale->id,
            'settlement' => 'refund',
            'refund_method' => 'mpesa',
            'items' => [
                [
                    'product_id' => $item->product_id,
                    'item_id' => $item->id,
                    'quantity' => 1,
                    'disposition' => 'restore',
                ],
            ],
        ])->assertSessionHas('success');

        $this->assertSame($before + 1, $this->qty($this->productA, $this->warehouse));
    }

    public function test_pos_return_refund_can_be_paid_out_to_card(): void
    {
        $sale = $this->sellAtPos(3);
        $before = $this->qty($this->productA, $this->warehouse);
        $item = $sale->items()->firstOrFail();

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $sale->branch_id,
            'source_type' => 'pos',
            'source_id' => $sale->id,
            'settlement' => 'refund',
            'refund_method' => 'card',
            'refund_reference' => 'CARD-QA-RETURN',
            'items' => [
                [
                    'product_id' => $item->product_id,
                    'item_id' => $item->id,
                    'quantity' => 1,
                    'disposition' => 'restore',
                ],
            ],
        ])->assertSessionHas('success');

        $refund = PaymentToCustomer::withoutGlobalScopes()
            ->where('pos_sale_id', $sale->id)
            ->where('type', 'refund')
            ->firstOrFail();

        $this->assertSame('card', $refund->method);
        $this->assertSame('CARD-QA-RETURN', $refund->reference);
        $this->assertEquals(100, (float) $refund->amount);
        $this->assertSame($before + 1, $this->qty($this->productA, $this->warehouse));
    }

    public function test_standalone_supplier_return_removes_stock_and_opens_pending_credit(): void
    {
        $before = $this->qty($this->productA, $this->warehouse);

        $this->standaloneSupplierReturn(2)->assertSessionHas('success');

        $return = SupplierReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertStringStartsWith('RS-', $return->return_number);
        $this->assertSame(SupplierReturn::CREDIT_PENDING, $return->credit_status);
        $this->assertEquals(120, (float) $return->total_amount);
        $this->assertSame($before - 2, $this->qty($this->productA, $this->warehouse));
    }

    public function test_supplier_return_against_a_received_po_uses_po_costs(): void
    {
        $item = $this->receivedPo(6);
        $before = $this->qty($this->productA, $this->warehouse);

        $this->actingAs($this->admin)->post(route('supplier-returns.store'), [
            'branch_id' => $this->warehouse->id,
            'purchase_order_id' => $item->purchase_order_id,
            'items' => [
                [
                    'product_id' => $this->productA->id,
                    'po_item_id' => $item->id,
                    'quantity' => 4,
                ],
            ],
        ])->assertSessionHas('success');

        $return = SupplierReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertSame($item->purchaseOrder->po_number, $return->source_reference);
        $this->assertEquals(240, (float) $return->total_amount, 'Value must come from the PO unit cost.');
        $this->assertSame($this->supplier->id, $return->supplier_id);
        $this->assertSame($before - 4, $this->qty($this->productA, $this->warehouse));
    }

    public function test_supplier_return_cannot_exceed_received_quantity(): void
    {
        $item = $this->receivedPo(6);

        $this->actingAs($this->admin)->post(route('supplier-returns.store'), [
            'branch_id' => $this->warehouse->id,
            'purchase_order_id' => $item->purchase_order_id,
            'items' => [
                ['product_id' => $this->productA->id, 'po_item_id' => $item->id, 'quantity' => 9],
            ],
        ])->assertSessionHasErrors('items');

        $this->assertSame(0, SupplierReturn::withoutGlobalScopes()->count());
    }

    public function test_standalone_supplier_return_over_stock_is_a_form_error(): void
    {
        $onHand = $this->qty($this->productA, $this->warehouse);

        $this->actingAs($this->admin)->post(route('supplier-returns.store'), [
            'branch_id' => $this->warehouse->id,
            'items' => [
                [
                    'product_id' => $this->productA->id,
                    'quantity' => $onHand + 1,
                    'unit_cost' => 60,
                ],
            ],
        ])->assertSessionHasErrors('items');

        $this->assertSame(0, SupplierReturn::withoutGlobalScopes()->count());
        $this->assertSame($onHand, $this->qty($this->productA, $this->warehouse));
    }

    public function test_marking_supplier_credit_received_records_the_reference(): void
    {
        $this->standaloneSupplierReturn(1)->assertSessionHas('success');
        $return = SupplierReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->actingAs($this->admin)->post(route('supplier-returns.credit', $return), [
            'credit_reference' => 'SUP-CN-77',
        ])->assertSessionHas('success');

        $return->refresh();
        $this->assertSame(SupplierReturn::CREDIT_RECEIVED, $return->credit_status);
        $this->assertSame('SUP-CN-77', $return->credit_reference);
        $this->assertNotNull($return->credit_received_at);
    }

    public function test_cancelling_supplier_return_puts_stock_back(): void
    {
        $before = $this->qty($this->productA, $this->warehouse);

        $this->standaloneSupplierReturn(2)->assertSessionHas('success');
        $return = SupplierReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertSame($before - 2, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)
            ->post(route('supplier-returns.cancel', $return))
            ->assertSessionHas('success');

        $this->assertSame('cancelled', $return->fresh()->status);
        $this->assertSame($before, $this->qty($this->productA, $this->warehouse));
    }

    public function test_supplier_return_is_rejected_on_a_branch_without_stock(): void
    {
        $this->warehouse->update(['holds_stock' => false]);

        $this->standaloneSupplierReturn(1)->assertForbidden();

        $this->assertSame(0, SupplierReturn::withoutGlobalScopes()->count());
    }

    public function test_processing_requires_the_permission(): void
    {
        $user = User::factory()->create(['email_verified_at' => now()]);

        $this->actingAs($user)->post(route('returns.store'), [])->assertForbidden();
        $this->actingAs($user)->post(route('supplier-returns.store'), [])->assertForbidden();
    }

    public function test_invoice_detail_lists_its_returns_and_net_total(): void
    {
        $invoice = $this->postInvoice(4); // 400 total
        $this->payInvoice($invoice);
        $this->invoiceReturn($invoice, 2)->assertSessionHas('success'); // 200 back

        $this->actingAs($this->admin)
            ->get(route('invoices.show', $invoice->fresh()))
            ->assertOk()
            ->assertInertia(fn (\Inertia\Testing\AssertableInertia $page) => $page
                ->component('invoices/show')
                ->has('returns', 1)
                ->where('returns.0.settlement', 'refund')
                ->where('returns.0.items.0.disposition', 'restore')
                ->where('returns_summary.returned_total', 200)
                ->where('returns_summary.refunded_total', 200)
                ->where('returns_summary.credit_total', 0)
                ->where('returns_summary.net_total', 200));
    }

    public function test_cancelled_returns_do_not_count_toward_the_net_total(): void
    {
        $invoice = $this->postInvoice(4);
        $this->payInvoice($invoice);
        $this->invoiceReturn($invoice, 2)->assertSessionHas('success');
        $return = CustomerReturn::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->actingAs($this->admin)->post(route('returns.cancel', $return))->assertSessionHas('success');

        $this->actingAs($this->admin)
            ->get(route('invoices.show', $invoice->fresh()))
            ->assertOk()
            ->assertInertia(fn (\Inertia\Testing\AssertableInertia $page) => $page
                ->has('returns', 1)
                ->where('returns.0.status', 'cancelled')
                ->where('returns_summary.returned_total', 0)
                ->where('returns_summary.net_total', 400));
    }
}
