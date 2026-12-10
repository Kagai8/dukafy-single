<?php

namespace Tests\Feature\Qa;

use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\PurchaseOrder;
use App\Models\Stock;
use App\Models\StockAdjustment;
use App\Models\StockAdjustmentRequest;
use App\Models\StockTransfer;
use App\Models\User;
use App\Support\StockLedger;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

/**
 * QA: the stock ledger is the single source of truth for every stock change.
 */
class StockLedgerTest extends QaTestCase
{
    private function stockId(): int
    {
        return (int) Stock::withoutGlobalScopes()
            ->where('product_id', $this->productA->id)
            ->where('branch_id', $this->warehouse->id)
            ->value('id');
    }

    private function postInvoice(int $quantity = 3): Invoice
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => $quantity, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect();

        return Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function sell(int $qty, string $status = 'completed'): PosSale
    {
        $payload = [
            'customer_id' => $this->walkIn->id,
            'status' => $status,
            'cart' => [['id' => $this->productA->id, 'qty' => $qty, 'price' => 100, 'priceType' => 'retail']],
        ];

        if ($status === 'completed') {
            $payload['payments'] = [['amount' => $qty * 100, 'method' => 'cash']];
        }

        $this->actingAs($this->admin)->post(route('pos.store'), $payload)->assertRedirect();

        return PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function lastEntry(): StockAdjustment
    {
        return StockAdjustment::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    public function test_invoice_post_void_and_refund_are_typed_ledger_movements(): void
    {
        $before = $this->qty($this->productA, $this->warehouse);

        $invoice = $this->postInvoice(3);
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));

        $sale = $this->lastEntry();
        $this->assertSame(StockLedger::SALE, $sale->movement_type);
        $this->assertSame('out', $sale->type);
        $this->assertSame(Invoice::class, $sale->source_type);
        $this->assertSame($invoice->id, (int) $sale->source_id);
        $this->assertSame($before - 3, (int) $sale->new_stock);
        $this->assertSame($before - 3, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)->post(route('invoices.void', $invoice->fresh()));

        $void = $this->lastEntry();
        $this->assertSame(StockLedger::SALE_VOID, $void->movement_type);
        $this->assertSame('in', $void->type);
        $this->assertSame($before, $this->qty($this->productA, $this->warehouse));

        $refunded = $this->postInvoice(2);
        $this->actingAs($this->admin)->post(route('invoices.post', $refunded));
        $this->actingAs($this->admin)->post(route('invoices.payment', $refunded->fresh()), [
            'payments' => [['amount' => 200, 'method' => 'cash', 'payment_date' => now()->toDateString()]],
        ]);
        $this->actingAs($this->admin)->post(route('invoices.refund', $refunded->fresh()));

        $refund = $this->lastEntry();
        $this->assertSame(StockLedger::REFUND, $refund->movement_type);
        $this->assertSame('in', $refund->type);
        $this->assertSame($before, $this->qty($this->productA, $this->warehouse));
    }

    public function test_pos_sale_and_resume_are_typed_ledger_movements(): void
    {
        $before = $this->qty($this->productA, $this->warehouse);

        $sale = $this->sell(2, 'parked');

        $entry = $this->lastEntry();
        $this->assertSame(StockLedger::POS_SALE, $entry->movement_type);
        $this->assertSame(PosSale::class, $entry->source_type);
        $this->assertSame($before - 2, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)->delete(route('pos.destroy', $sale));

        $resume = $this->lastEntry();
        $this->assertSame(StockLedger::POS_RESUME, $resume->movement_type);
        $this->assertSame('in', $resume->type);
        $this->assertSame($before, $this->qty($this->productA, $this->warehouse));
    }

    public function test_pos_sale_beyond_stock_rolls_the_whole_sale_back(): void
    {
        $this->stockAt($this->productA, $this->warehouse, 2);

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [['id' => $this->productA->id, 'qty' => 5, 'price' => 100, 'priceType' => 'retail']],
            'payments' => [['amount' => 500, 'method' => 'cash']],
        ])->assertSessionHas('error');

        $this->assertSame(2, $this->qty($this->productA, $this->warehouse));
        $this->assertSame(0, PosSale::withoutGlobalScopes()->count());
        $this->assertSame(0, StockAdjustment::withoutGlobalScopes()->count());
    }

    public function test_transfer_dispatch_and_receipt_write_both_sides_of_the_ledger(): void
    {
        $sourceBefore = $this->qty($this->productA, $this->warehouse);
        $destBefore = $this->qty($this->productA, $this->branch);

        $this->actingAs($this->admin)->post(route('stock-transfers.store'), [
            'source_branch_id' => $this->warehouse->id,
            'destination_branch_id' => $this->branch->id,
            'transfer_date' => now()->toDateString(),
            'items' => [['product_id' => $this->productA->id, 'quantity' => 5]],
        ])->assertRedirect();

        $transfer = StockTransfer::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->actingAs($this->admin)->post(route('stock-transfers.initiate', $transfer));
        $this->actingAs($this->admin)->post(route('stock-transfers.approve', $transfer->fresh()));
        $this->actingAs($this->admin)->post(route('stock-transfers.send', $transfer->fresh()), [
            'delivery_type' => 'external',
            'carrier_name' => 'QA Couriers',
        ]);

        $out = $this->lastEntry();
        $this->assertSame(StockLedger::TRANSFER_OUT, $out->movement_type);
        $this->assertSame('out', $out->type);
        $this->assertSame($transfer->id, (int) $out->related_transfer_id);
        $this->assertSame(StockTransfer::class, $out->source_type);
        $this->assertSame($sourceBefore - 5, $this->qty($this->productA, $this->warehouse));

        $this->actingAs($this->admin)->post(route('stock-transfers.receive', $transfer->fresh()));

        $in = $this->lastEntry();
        $this->assertSame(StockLedger::TRANSFER_IN, $in->movement_type);
        $this->assertSame('in', $in->type);
        $this->assertSame($transfer->id, (int) $in->related_transfer_id);
        $this->assertSame($destBefore + 5, $this->qty($this->productA, $this->branch), 'Receipt credits the destination.');
    }

    public function test_purchase_receipt_is_typed(): void
    {
        $this->actingAs($this->admin)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'items' => [['product_id' => $this->productA->id, 'quantity' => 10, 'cost' => 60]],
        ])->assertRedirect();

        $po = PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->actingAs($this->admin)->post(route('purchase-orders.mark-ordered', $po));
        $this->actingAs($this->admin)->post(route('purchase-orders.receive', $po->fresh()));

        $receipt = $this->lastEntry();
        $this->assertSame(StockLedger::PURCHASE_RECEIPT, $receipt->movement_type);
        $this->assertSame(PurchaseOrder::class, $receipt->source_type);
        $this->assertSame($po->id, (int) $receipt->source_id);

    }

    public function test_manual_adjustment_and_approved_request_are_typed(): void
    {
        $this->actingAs($this->admin)->post(route('stock-adjustments.store'), [
            'stock_id' => $this->stockId(),
            'type' => 'in',
            'adjustment_reason_id' => $this->reasonId('Damaged'),
            'quantity' => 4,
        ])->assertRedirect();

        $manual = $this->lastEntry();
        $this->assertSame(StockLedger::ADJUSTMENT, $manual->movement_type);
        $this->assertNull($manual->source_type);

        $this->actingAs($this->admin)->post(route('stock-adjustment-requests.store'), [
            'branch_id' => $this->warehouse->id,
            'product_id' => $this->productA->id,
            'adjustment_reason_id' => $this->reasonId('Damaged'),
            'quantity' => -3,
        ]);

        $request = StockAdjustmentRequest::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->actingAs($this->admin)->post(route('stock-adjustment-requests.submit', $request));
        $this->actingAs($this->admin)->post(route('stock-adjustment-requests.approve', $request->fresh()));

        $approved = $this->lastEntry();
        $this->assertSame(StockLedger::ADJUSTMENT_REQUEST, $approved->movement_type);
        $this->assertSame(StockAdjustmentRequest::class, $approved->source_type);
        $this->assertSame($request->id, (int) $approved->source_id);
    }

    public function test_service_rejects_a_movement_in_the_wrong_direction(): void
    {
        $this->expectException(RuntimeException::class);

        StockLedger::post((int) $this->productA->id, (int) $this->warehouse->id, -5, StockLedger::PURCHASE_RECEIPT);
    }

    public function test_verify_command_passes_on_a_ledger_built_stock_table(): void
    {
        $this->actingAs($this->admin);
        Stock::withoutGlobalScopes()->delete();

        StockLedger::post((int) $this->productA->id, (int) $this->warehouse->id, 40, StockLedger::DIRECT_GOODS_IN);
        StockLedger::post((int) $this->productB->id, (int) $this->warehouse->id, 10, StockLedger::DIRECT_GOODS_IN);
        StockLedger::post((int) $this->productA->id, (int) $this->warehouse->id, -6, StockLedger::ADJUSTMENT);

        $this->artisan('stock:verify')->assertSuccessful();
    }

    public function test_verify_command_flags_rows_written_behind_the_ledger(): void
    {
        Stock::withoutGlobalScopes()
            ->where('product_id', $this->productA->id)
            ->where('branch_id', $this->warehouse->id)
            ->update(['current_stock' => 999]);

        $this->artisan('stock:verify')->assertFailed();
    }

    public function test_ledger_endpoint_returns_history_and_needs_the_adjustment_permission(): void
    {
        $invoice = $this->postInvoice(2);
        $this->actingAs($this->admin)->post(route('invoices.post', $invoice));

        $stockId = $this->stockId();

        $this->actingAs($this->admin)
            ->getJson(route('stocks.ledger', $stockId))
            ->assertOk()
            ->assertJsonPath('product.sku', 'QA-WIDGET-A')
            ->assertJsonPath('entries.0.movement', StockLedger::SALE)
            ->assertJsonPath('entries.0.movement_label', 'Sale')
            ->assertJsonPath('entries.0.source_type', Invoice::class);

        $clerk = User::create([
            'name' => 'QA Stock Clerk',
            'email' => 'qa.stock.clerk@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $clerk->givePermissionTo('access-general-stock');

        $this->actingAs($clerk->fresh())
            ->getJson(route('stocks.ledger', $stockId))
            ->assertForbidden();
    }
}
