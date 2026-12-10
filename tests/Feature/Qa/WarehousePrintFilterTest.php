<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\PurchaseOrder;
use App\Models\StockTransfer;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Phase 11.12 — date windows on the Inbound and Dispatch registers, and
 * the print-after-create handoff from the PO dialog.
 */
class WarehousePrintFilterTest extends QaTestCase
{
    protected function pack(Branch $branch): Branch
    {
        $branch->update([
            'warehouse_pack' => 'standard',
            'warehouse_features' => Branch::warehousePackFeatures('standard'),
        ]);

        return $branch->fresh();
    }

    protected function po(array $attributes = []): PurchaseOrder
    {
        return PurchaseOrder::withoutGlobalScopes()->create(array_merge([
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'user_id' => $this->admin->id,
            'requested_by_id' => $this->admin->id,
            'requested_at' => now(),
            'po_number' => 'PO-FILTER-'.uniqid(),
            'order_date' => now()->toDateString(),
            'expected_delivery_date' => now()->toDateString(),
            'total_amount' => 600,
            'status' => 'ordered',
        ], $attributes));
    }

    protected function transfer(array $attributes = []): StockTransfer
    {
        return StockTransfer::withoutGlobalScopes()->create(array_merge([
            'source_branch_id' => $this->warehouse->id,
            'destination_branch_id' => $this->branch->id,
            'status' => 'sent',
            'transfer_date' => now()->toDateString(),
            'reference' => 'TR-FILTER-'.uniqid(),
            'user_id' => $this->admin->id,
        ], $attributes));
    }

    public function test_inbound_tab_filters_orders_by_expected_delivery_window(): void
    {
        $this->pack($this->warehouse);

        $early = $this->po([
            'order_date' => now()->subDays(30)->toDateString(),
            'expected_delivery_date' => now()->subDays(20)->toDateString(),
        ]);
        $mid = $this->po([
            'order_date' => now()->subDays(10)->toDateString(),
            'expected_delivery_date' => now()->toDateString(),
        ]);
        $late = $this->po([
            'order_date' => now()->subDays(10)->toDateString(),
            'expected_delivery_date' => now()->addDays(20)->toDateString(),
        ]);
        // No expected date: the window falls back to the order date.
        $undated = $this->po([
            'order_date' => now()->subDays(40)->toDateString(),
            'expected_delivery_date' => null,
        ]);

        $from = now()->subDays(5)->toDateString();
        $to = now()->addDays(5)->toDateString();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id."&date_from={$from}&date_to={$to}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('filters.date_from', $from)
                ->where('filters.date_to', $to)
                ->where('inbound.total', 1)
                ->where('inbound.data.0.id', $mid->id)
                ->where('inbound.data.0.number', $mid->po_number)
            );

        // A malformed date is ignored rather than narrowing the register.
        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id.'&date_from=not-a-date')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.date_from', null)
                ->where('inbound.total', 4)
                ->where('inbound.data.0.id', $late->id)
                ->where('inbound.data.1.id', $mid->id)
                ->where('inbound.data.2.id', $early->id)
                ->where('inbound.data.3.id', $undated->id)
            );
    }

    public function test_inbound_defaults_to_the_current_month_with_registry_counts(): void
    {
        $this->pack($this->warehouse);

        $thisMonth = $this->po(['status' => 'draft']);
        $lastMonth = $this->po([
            'order_date' => now()->subMonthsNoOverflow(1)->startOfMonth()->toDateString(),
            'expected_delivery_date' => now()->subMonthsNoOverflow(1)->startOfMonth()->toDateString(),
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.sub', 'po')
                ->where('filters.date_from', now()->startOfMonth()->toDateString())
                ->where('filters.date_to', now()->endOfMonth()->toDateString())
                ->where('inbound.total', 1)
                ->where('inbound.data.0.id', $thisMonth->id)
                ->where('inboundCounts.all', 1)
                ->where('inboundCounts.awaiting', 1)
                ->where('inboundStats.awaiting', 1)
                ->where('inboundStats.value', 600)
            );

        $this->assertNotNull($lastMonth);
    }

    public function test_dispatch_tab_filters_by_delivery_window(): void
    {
        $this->pack($this->warehouse);

        $queued = $this->transfer([
            'status' => 'draft',
            'transfer_date' => now()->toDateString(),
            'delivery_time' => null,
        ]);
        $onTheRoad = $this->transfer([
            'status' => 'sent',
            'transfer_date' => now()->subDays(30)->toDateString(),
            'delivery_time' => now()->toDateString(),
        ]);
        $this->transfer([
            'status' => 'sent',
            'transfer_date' => now()->subDays(40)->toDateString(),
            'delivery_time' => now()->subDays(40)->toDateString(),
        ]);

        $today = now()->toDateString();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id."&date_from={$today}&date_to={$today}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('filters.date_from', $today)
                ->where('dispatch.total', 2)
                ->where('dispatch.data.0.id', $onTheRoad->id)
                ->where('dispatch.data.1.id', $queued->id)
                ->where('can.printTransfers', true)
            );
    }

    public function test_creating_from_inbound_can_hand_the_po_to_the_printer(): void
    {
        $this->pack($this->warehouse);

        $payload = [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'expected_delivery_date' => now()->addDays(2)->toDateString(),
            'from_inbound' => true,
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 5, 'cost' => 60],
            ],
        ];

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.store'), $payload + ['print_after' => true])
            ->assertRedirect('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertSessionHas('print_purchase_order');

        $created = PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
        $this->assertSame('draft', $created->status);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('printPurchaseOrder', $created->id)
                ->where('inboundOperator.can.print', true)
            );
    }

    public function test_creating_without_the_print_toggle_leaves_the_printer_alone(): void
    {
        $this->pack($this->warehouse);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.store'), [
                'supplier_id' => $this->supplier->id,
                'branch_id' => $this->warehouse->id,
                'order_date' => now()->toDateString(),
                'from_inbound' => true,
                'items' => [
                    ['product_id' => $this->productA->id, 'quantity' => 2, 'cost' => 60],
                ],
            ])
            ->assertSessionMissing('print_purchase_order');

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('printPurchaseOrder', null)
            );
    }
}
