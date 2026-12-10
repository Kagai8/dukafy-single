<?php

namespace Tests\Feature\Qa;

use App\Models\PosSale;
use App\Models\PurchaseOrder;
use App\Models\StockLot;
use App\Support\StockLedger;

/**
 * QA: batch and expiry capture at receiving, then FEFO consumption at the till.
 */
class BatchTrackingTest extends QaTestCase
{
    public function test_receiving_a_batch_product_records_the_lot_and_expiry(): void
    {
        $product = $this->makeProduct('QA Batch Milk', 120, 100, 80);
        $product->update(['tracks_batch' => true]);
        $this->stockAt($product, $this->warehouse, 0);

        $this->actingAs($this->admin)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'items' => [['product_id' => $product->id, 'quantity' => 10, 'cost' => 80]],
        ])->assertRedirect();

        $po = PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->actingAs($this->admin)->post(route('purchase-orders.mark-ordered', $po))->assertRedirect();

        $lineId = $po->items()->firstOrFail()->id;
        $expiry = now()->addMonths(2)->toDateString();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po->fresh()), [
                'items' => [[
                    'id' => $lineId,
                    'good' => 10,
                    'damaged' => 0,
                    'missing' => 0,
                    'batch_no' => 'LOT-MILK-01',
                    'expiry_date' => $expiry,
                ]],
            ])
            ->assertRedirect();

        $lot = StockLot::withoutGlobalScopes()
            ->where('product_id', $product->id)
            ->where('branch_id', $this->warehouse->id)
            ->firstOrFail();

        $this->assertSame('LOT-MILK-01', $lot->batch_no);
        $this->assertSame($expiry, $lot->expiry_date->toDateString());
        $this->assertSame(10.0, (float) $lot->quantity_remaining);
        $this->assertSame(10, $this->qty($product, $this->warehouse));
    }

    public function test_selling_consumes_the_soonest_expiry_lot_first(): void
    {
        $product = $this->makeProduct('QA FEFO Juice', 100, 80, 60);
        $product->update(['tracks_batch' => true]);

        $soon = now()->addWeek()->toDateString();
        $later = now()->addMonths(3)->toDateString();

        StockLedger::post(
            $product->id, $this->warehouse->id, 5,
            StockLedger::PURCHASE_RECEIPT,
            userId: $this->admin->id,
            batchNo: 'LOT-SOON', expiryDate: $soon,
        );
        StockLedger::post(
            $product->id, $this->warehouse->id, 5,
            StockLedger::PURCHASE_RECEIPT,
            userId: $this->admin->id,
            batchNo: 'LOT-LATER', expiryDate: $later,
        );

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $product->id, 'qty' => 6, 'price' => 100, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 600, 'method' => 'cash']],
        ])->assertRedirect();

        $this->assertNotEmpty(PosSale::withoutGlobalScopes()->pluck('id'));

        $lots = StockLot::withoutGlobalScopes()
            ->where('product_id', $product->id)
            ->where('branch_id', $this->warehouse->id)
            ->get();

        $this->assertNull(
            $lots->firstWhere('batch_no', 'LOT-SOON'),
            'The soonest-expiry lot should be fully consumed and removed.',
        );

        $remaining = $lots->firstWhere('batch_no', 'LOT-LATER');
        $this->assertNotNull($remaining);
        $this->assertSame(4.0, (float) $remaining->quantity_remaining);
        $this->assertSame(4, $this->qty($product, $this->warehouse));
    }
}
