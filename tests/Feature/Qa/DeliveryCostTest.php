<?php

namespace Tests\Feature\Qa;

use App\Models\PurchaseOrder;
use App\Models\StockLocationAllocation;
use App\Models\WarehouseLocation;

/**
 * QA: delivery costs (Phase 11.6b) — the optional cost captured when a PO is
 * received, correcting it after receipt, and the post-receipt putaway prompt.
 */
class DeliveryCostTest extends QaTestCase
{
    protected function createPo(int $qty = 10, float $cost = 60): PurchaseOrder
    {
        $this->actingAs($this->admin)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'order_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => $qty, 'cost' => $cost],
            ],
        ])->assertRedirect();

        return PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    protected function orderedPo(int $qty = 10): PurchaseOrder
    {
        $po = $this->createPo($qty);
        $this->actingAs($this->admin)->post(route('purchase-orders.mark-ordered', $po))->assertRedirect();

        return $po->fresh();
    }

    protected function bin(string $code = 'B-01', ?int $capacity = null): WarehouseLocation
    {
        return WarehouseLocation::create([
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => $code,
            'name' => $code,
            'capacity' => $capacity,
        ]);
    }

    public function test_receipt_captures_an_optional_delivery_cost(): void
    {
        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [
                'delivery_cost' => 750,
                'delivery_cost_paid' => true,
            ])
            ->assertRedirect();

        $po->refresh();
        $this->assertSame('received', $po->status);
        $this->assertEquals(750, (float) $po->delivery_cost);
        $this->assertTrue($po->delivery_cost_paid);
        $this->assertSame(10, $this->qty($this->productA) - 100);
    }

    public function test_receipt_allows_leaving_the_cost_blank(): void
    {
        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [])
            ->assertRedirect();

        $po->refresh();
        $this->assertSame('received', $po->status);
        $this->assertNull($po->delivery_cost);
        $this->assertFalse($po->delivery_cost_paid);
    }

    public function test_delivery_cost_can_be_corrected_only_after_receipt(): void
    {
        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.delivery-cost.update', $po), ['delivery_cost' => 500])
            ->assertSessionHas('error');

        $this->assertNull($po->fresh()->delivery_cost);

        $this->actingAs($this->admin)->post(route('purchase-orders.receive', $po), [])->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.delivery-cost.update', $po->fresh()), [
                'delivery_cost' => 900,
                'delivery_cost_paid' => false,
            ])
            ->assertRedirect();

        $po->refresh();
        $this->assertEquals(900, (float) $po->delivery_cost);
        $this->assertFalse($po->delivery_cost_paid);
    }

    public function test_receipts_with_bins_carry_a_putaway_prompt(): void
    {
        $bin = $this->bin('B-01', 40);

        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [])
            ->assertSessionHas('putaway');

        $payload = session('putaway');

        $this->assertSame($po->id, $payload['source_id']);
        $this->assertSame($this->productA->id, $payload['items'][0]['product_id']);
        $this->assertSame(10.0, $payload['items'][0]['quantity']);
        $this->assertSame($bin->id, $payload['bins'][0]['id']);
        $this->assertSame(40, $payload['bins'][0]['free']);
    }

    public function test_receipts_without_bins_skip_the_putaway_prompt(): void
    {
        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [])
            ->assertSessionMissing('putaway');
    }

    public function test_putaway_batch_places_received_goods_into_bins(): void
    {
        $bin = $this->bin('B-01', 40);

        $this->actingAs($this->admin)
            ->post(route('warehousing.putaway.batch'), [
                'items' => [[
                    'warehouse_location_id' => $bin->id,
                    'product_id' => $this->productA->id,
                    'quantity' => 12,
                ]],
            ])
            ->assertSessionHasNoErrors();

        $allocation = StockLocationAllocation::query()
            ->where('warehouse_location_id', $bin->id)
            ->where('product_id', $this->productA->id)
            ->first();

        $this->assertNotNull($allocation);
        $this->assertSame(12, (int) $allocation->quantity);
    }

    public function test_putaway_batch_respects_bin_capacity(): void
    {
        $bin = $this->bin('B-01', 5);

        $this->actingAs($this->admin)
            ->post(route('warehousing.putaway.batch'), [
                'items' => [[
                    'warehouse_location_id' => $bin->id,
                    'product_id' => $this->productA->id,
                    'quantity' => 8,
                ]],
            ])
            ->assertSessionHasErrors('items');

        $this->assertSame(0, StockLocationAllocation::query()->count());
    }
}
