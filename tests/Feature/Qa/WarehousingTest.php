<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\DockBooking;
use App\Models\PurchaseOrder;
use App\Models\StockAdjustment;
use App\Models\StockLot;
use App\Models\StockTransfer;
use App\Models\User;
use App\Models\WarehouseDock;
use App\Models\WarehouseLocation;
use App\Models\WarehouseTask;
use App\Support\StockLedger;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: shared warehousing board (Phase 9).
 */
class WarehousingTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack, array $overrides = []): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => array_merge(Branch::warehousePackFeatures($pack), $overrides),
        ]);

        return $branch->fresh();
    }

    protected function purchaseOrder(Branch $branch, array $attributes = []): PurchaseOrder
    {
        return PurchaseOrder::create(array_merge([
            'supplier_id' => $this->supplier->id,
            'branch_id' => $branch->id,
            'user_id' => $this->admin->id,
            'requested_by_id' => $this->admin->id,
            'requested_at' => now(),
            'po_number' => 'PO-QA-'.uniqid(),
            'order_date' => now()->subDays(10)->toDateString(),
            'expected_delivery_date' => now()->subDays(3)->toDateString(),
            'total_amount' => 12000,
            'status' => 'ordered',
        ], $attributes));
    }

    protected function sentTransfer(Branch $source, Branch $destination, array $attributes = []): StockTransfer
    {
        return StockTransfer::create(array_merge([
            'source_branch_id' => $source->id,
            'destination_branch_id' => $destination->id,
            'status' => 'sent',
            'transfer_date' => now()->subDays(5)->toDateString(),
            'reference' => 'TR-QA-'.uniqid(),
            'user_id' => $this->admin->id,
            'delivery_time' => now()->subDays(2)->toDateString(),
            'carrier_name' => 'QA Courier',
            'tracking_reference' => 'TRACK-QA',
        ], $attributes));
    }

    protected function move(Branch $branch, \App\Models\Product $product, int $delta, string $movement): void
    {
        StockLedger::post($product->id, $branch->id, $delta, $movement, null, null, null, $this->admin->id);
    }

    protected function receive(Branch $branch, \App\Models\Product $product, int $quantity, int $daysAgo, string $movement = StockLedger::PURCHASE_RECEIPT): void
    {
        $this->move($branch, $product, $quantity, $movement);

        StockLot::withoutGlobalScopes()
            ->where('product_id', $product->id)
            ->where('branch_id', $branch->id)
            ->orderByDesc('id')
            ->first()
            ->update(['received_at' => now()->subDays($daysAgo)]);
    }

    public function test_board_is_forbidden_when_no_branch_in_scope_carries_a_pack(): void
    {
        Branch::query()->update([
            'warehouse_pack' => Branch::WAREHOUSE_PACK_NONE,
            'warehouse_features' => null,
        ]);

        $this->actingAs($this->admin)->get('/warehousing')->assertForbidden();
    }

    public function test_board_requires_a_warehouse_related_permission(): void
    {
        $this->pack($this->warehouse, 'standard');

        $user = User::create([
            'name' => 'QA Storekeeper',
            'email' => 'qa.storekeeper@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);

        $this->actingAs($user)->get('/warehousing')->assertForbidden();

        $user->givePermissionTo('access-general-stock');
        $this->actingAs($user->fresh())->get('/warehousing')->assertOk();
    }

    public function test_board_reports_overdue_deliveries_and_dispatch(): void
    {
        $this->pack($this->warehouse, 'standard');
        $order = $this->purchaseOrder($this->warehouse);
        $transfer = $this->sentTransfer($this->warehouse, $this->branch);

        $this->actingAs($this->admin)
            ->get('/warehousing?branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('selectedBranch.id', $this->warehouse->id)
                ->where('stats.due', 1)
                ->where('stats.overdue', 1)
                ->where('stats.dispatch', 1)
                ->where('stats.dispatch_overdue', 1)
                ->where('attention', fn ($items) => count($items) === 2)
                ->where('attention.0.title', $order->po_number)
                ->where('attention.1.title', $transfer->reference)
            );
    }

    public function test_inbound_tab_lists_awaiting_orders_with_overdue_flags(): void
    {
        $this->pack($this->warehouse, 'standard');
        $late = $this->purchaseOrder($this->warehouse);
        $onTime = $this->purchaseOrder($this->warehouse, [
            'po_number' => 'PO-QA-ONTIME',
            'expected_delivery_date' => now()->addDays(4)->toDateString(),
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id
                .'&date_from='.now()->subMonths(2)->toDateString()
                .'&date_to='.now()->addMonths(2)->toDateString())
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('tab', 'inbound')
                ->has('inbound.data', 2)
                ->where('inbound.data.0.number', $onTime->po_number)
                ->where('inbound.data.0.overdue', false)
                ->where('inbound.data.1.number', $late->po_number)
                ->where('inbound.data.1.overdue', true)
                ->where('inbound.data.1.schedule', null)
                ->has('inboundOperator.suppliers')
                ->has('inboundOperator.products')
            );
    }

    public function test_dispatch_tab_lists_sent_transfers_with_destination(): void
    {
        $this->pack($this->warehouse, 'standard');
        $transfer = $this->sentTransfer($this->warehouse, $this->branch);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'dispatch')
                ->has('dispatch.data', 1)
                ->where('dispatch.data.0.reference', $transfer->reference)
                ->where('dispatch.data.0.destination', $this->branch->name)
                ->where('dispatch.data.0.overdue', true)
            );
    }

    public function test_tabs_are_gated_by_the_branch_feature_map(): void
    {
        $this->pack($this->warehouse, 'standard', ['aging_report' => false]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=aging&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'overview')
                ->where('tabs', fn ($tabs) => collect($tabs)
                    ->firstWhere('id', 'aging')['enabled'] === false
                    && collect($tabs)->firstWhere('id', 'inbound')['enabled'] === true
                )
            );
    }

    public function test_aging_splits_a_product_across_buckets_by_lot(): void
    {
        $this->pack($this->warehouse, 'standard');
        $this->stockAt($this->productA, $this->warehouse, 0);

        // 100 units landed 45 days ago; a sale of 10 comes off that oldest lot.
        $this->receive($this->warehouse, $this->productA, 100, 45);
        $this->move($this->warehouse, $this->productA, -10, StockLedger::SALE);

        // 20 more units landed today, so the product sits in two buckets.
        $this->receive($this->warehouse, $this->productA, 20, 0);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=aging&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'aging')
                ->where('agingBuckets.31-60.lines', 1)
                ->where('agingBuckets.31-60.quantity', 90)
                ->where('agingBuckets.0-30.lines', 1)
                ->where('agingBuckets.0-30.quantity', 20)
                ->has('aging.data', 2)
                ->where('aging.data.0.sku', 'QA-WIDGET-A')
                ->where('aging.data.0.bucket', '31-60')
                ->where('aging.data.0.quantity', 90)
                ->where('aging.data.0.age_days', 45)
                ->where('aging.data.0.lots', 1)
                ->where('aging.data.1.bucket', '0-30')
                ->where('aging.data.1.quantity', 20)
                ->where('aging.data.1.received', now()->toDateString())
            );
    }

    public function test_fifo_sales_consume_the_oldest_lot_first(): void
    {
        $this->pack($this->warehouse, 'standard');
        $this->stockAt($this->productA, $this->warehouse, 0);

        $this->receive($this->warehouse, $this->productA, 100, 45);
        $this->receive($this->warehouse, $this->productA, 50, 10);

        // 120 out empties the 45-day lot and takes 20 from the 10-day lot.
        $this->move($this->warehouse, $this->productA, -120, StockLedger::SALE);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=aging&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('agingBuckets.31-60.lines', 0)
                ->where('agingBuckets.0-30.lines', 1)
                ->where('agingBuckets.0-30.quantity', 30)
                ->has('aging.data', 1)
                ->where('aging.data.0.sku', 'QA-WIDGET-A')
                ->where('aging.data.0.quantity', 30)
                ->where('aging.data.0.age_days', 10)
                ->where('aging.data.0.lots', 1)
            );
    }

    public function test_a_return_after_stock_out_starts_a_fresh_lot(): void
    {
        $this->pack($this->warehouse, 'standard');
        $this->stockAt($this->productA, $this->warehouse, 0);

        $this->receive($this->warehouse, $this->productA, 100, 80);
        $this->move($this->warehouse, $this->productA, -100, StockLedger::SALE);
        $this->move($this->warehouse, $this->productA, 5, StockLedger::CUSTOMER_RETURN);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=aging&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('agingBuckets.90+.lines', 0)
                ->where('agingBuckets.0-30.lines', 1)
                ->where('agingBuckets.0-30.quantity', 5)
                ->where('aging.data.0.age_days', 0)
                ->where('aging.data.0.received', now()->toDateString())
            );
    }

    public function test_unassigned_stock_surfaces_value_age_and_attention(): void
    {
        $this->pack($this->warehouse, 'advanced');

        StockLot::withoutGlobalScopes()->create([
            'product_id' => $this->productA->id,
            'branch_id' => $this->warehouse->id,
            'received_at' => now()->subDays(40),
            'quantity_received' => 100,
            'quantity_remaining' => 100,
            'movement_type' => 'opening',
            'is_opening' => true,
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=locations&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('locations.summary.unassigned_lines', 2)
                ->where('locations.summary.unassigned_units', 150)
                ->where('locations.summary.unassigned_value', 22500)
                ->where('locations.products.0.sku', 'QA-WIDGET-A')
                ->where('locations.products.0.unassigned', 100)
                ->where('locations.products.0.unassigned_value', 10000)
                ->where('locations.products.0.age_days', 40)
                ->where('attention', fn ($items) => collect($items)
                    ->contains(fn ($item) => $item['type'] === 'unplaced'
                        && $item['title'] === '150 units not in a bin'
                        && $item['days'] === 40))
            );
    }

    public function test_receiving_a_po_completes_its_dock_booking(): void
    {
        $this->pack($this->warehouse, 'advanced');
        $order = $this->purchaseOrder($this->warehouse);
        $dock = WarehouseDock::create(['branch_id' => $this->warehouse->id, 'name' => 'QA Bay']);

        $booking = DockBooking::create([
            'branch_id' => $this->warehouse->id,
            'warehouse_dock_id' => $dock->id,
            'direction' => DockBooking::DIRECTION_INBOUND,
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addHour(),
            'status' => DockBooking::STATUS_CHECKED_IN,
            'purchase_order_id' => $order->id,
            'created_by_id' => $this->admin->id,
        ]);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $order), [])
            ->assertRedirect();

        $booking->refresh();
        $this->assertSame(DockBooking::STATUS_COMPLETED, $booking->status);
        $this->assertNotNull($booking->completed_at);
    }

    public function test_cancelling_a_po_releases_its_dock_booking(): void
    {
        $this->pack($this->warehouse, 'advanced');
        $order = $this->purchaseOrder($this->warehouse);
        $dock = WarehouseDock::create(['branch_id' => $this->warehouse->id, 'name' => 'QA Bay 2']);

        $booking = DockBooking::create([
            'branch_id' => $this->warehouse->id,
            'warehouse_dock_id' => $dock->id,
            'direction' => DockBooking::DIRECTION_INBOUND,
            'starts_at' => now()->addHour(),
            'ends_at' => now()->addHours(2),
            'status' => DockBooking::STATUS_BOOKED,
            'purchase_order_id' => $order->id,
            'created_by_id' => $this->admin->id,
        ]);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.cancel', $order))
            ->assertRedirect();

        $this->assertSame(DockBooking::STATUS_CANCELLED, $booking->fresh()->status);
    }

    public function test_labels_print_only_when_the_feature_is_enabled(): void
    {
        $this->pack($this->warehouse, 'standard');

        $this->actingAs($this->admin)
            ->get('/warehousing/labels?branch='.$this->warehouse->id)
            ->assertOk()
            ->assertSee('QA Widget A')
            ->assertSee('QA-WIDGET-A');

        $this->pack($this->warehouse, 'standard', ['stock_labels' => false]);

        $this->actingAs($this->admin)
            ->get('/warehousing/labels?branch='.$this->warehouse->id)
            ->assertForbidden();
    }

    public function test_standard_overview_ships_flow_value_spend_and_upcoming(): void
    {
        $this->pack($this->warehouse, 'standard');

        $this->purchaseOrder($this->warehouse, [
            'po_number' => 'PO-QA-RECEIVED',
            'status' => 'received',
            'received_at' => now(),
            'delivery_cost' => 450,
        ]);

        $this->purchaseOrder($this->warehouse, [
            'po_number' => 'PO-QA-SOON',
            'expected_delivery_date' => now()->addDays(2)->toDateString(),
        ]);

        StockAdjustment::create([
            'product_id' => $this->productA->id,
            'branch_id' => $this->warehouse->id,
            'user_id' => $this->admin->id,
            'type' => 'in',
            'movement_type' => 'adjustment',
            'quantity' => 40,
            'old_stock' => 100,
            'new_stock' => 140,
        ]);

        StockAdjustment::create([
            'product_id' => $this->productB->id,
            'branch_id' => $this->warehouse->id,
            'user_id' => $this->admin->id,
            'type' => 'out',
            'movement_type' => 'adjustment',
            'quantity' => 10,
            'old_stock' => 50,
            'new_stock' => 40,
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('overview.today', null)
                ->has('overview.flow', 14)
                ->where('overview.flow.13.inbound', 40)
                ->where('overview.flow.13.outbound', 10)
                ->where('overview.categories.0.name', 'QA Category')
                ->where('overview.categories.0.value', fn ($value) => (float) $value === 22500.0)
                ->where('overview.spend.total', fn ($value) => (float) $value === 450.0)
                ->has('overview.upcoming', 1)
                ->where('overview.upcoming.0.number', 'PO-QA-SOON')
                ->has('overview.recent', 2)
                ->where('overview.recent.0.change', -10)
                ->where('overview.recent.0.tone', 'out')
            );
    }

    public function test_advanced_overview_adds_todays_control_room(): void
    {
        $this->pack($this->warehouse, 'advanced');

        $dock = WarehouseDock::create([
            'branch_id' => $this->warehouse->id,
            'name' => 'Bay 1',
            'capacity' => 2,
            'is_active' => true,
            'sort_order' => 1,
        ]);

        DockBooking::create([
            'branch_id' => $this->warehouse->id,
            'warehouse_dock_id' => $dock->id,
            'direction' => DockBooking::DIRECTION_INBOUND,
            'starts_at' => now()->setTime(9, 30),
            'ends_at' => now()->setTime(10, 30),
            'status' => DockBooking::STATUS_BOOKED,
        ]);

        WarehouseTask::create([
            'branch_id' => $this->warehouse->id,
            'type' => WarehouseTask::TYPE_GENERAL,
            'title' => 'QA putaway sweep',
            'priority' => WarehouseTask::PRIORITY_NORMAL,
            'status' => WarehouseTask::STATUS_OPEN,
            'created_by_id' => $this->admin->id,
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing?branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('overview.today.docks.0.dock', 'Bay 1')
                ->where('overview.today.docks.0.time', '09:30')
                ->where('overview.today.docks.0.direction', 'inbound')
                ->where('overview.today.tasks', 1)
                ->where('overview.today.putaway', 2)
                ->where('labelTypes.products', true)
                ->where('labelTypes.locations', true)
                ->where('labelTypes.docks', true)
            );
    }

    public function test_label_hub_flags_types_by_branch_feature_map(): void
    {
        $this->pack($this->warehouse, 'standard');

        $this->actingAs($this->admin)
            ->get('/warehousing?branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('labelTypes.products', true)
                ->where('labelTypes.locations', false)
                ->where('labelTypes.docks', false)
            );
    }

    public function test_location_and_dock_sheets_require_their_features(): void
    {
        $this->pack($this->warehouse, 'standard');

        $this->actingAs($this->admin)
            ->get('/warehousing/labels?branch='.$this->warehouse->id.'&type=locations')
            ->assertForbidden();

        $this->actingAs($this->admin)
            ->get('/warehousing/labels?branch='.$this->warehouse->id.'&type=docks')
            ->assertForbidden();

        $this->pack($this->warehouse, 'advanced');

        $zone = WarehouseLocation::create([
            'branch_id' => $this->warehouse->id,
            'kind' => WarehouseLocation::KIND_ZONE,
            'code' => 'A',
            'name' => 'Ambient',
            'sort_order' => 1,
            'is_active' => true,
        ]);

        WarehouseLocation::create([
            'branch_id' => $this->warehouse->id,
            'parent_id' => $zone->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => 'B-01',
            'capacity' => 120,
            'sort_order' => 1,
            'is_active' => true,
        ]);

        WarehouseDock::create([
            'branch_id' => $this->warehouse->id,
            'name' => 'Receiving Bay',
            'capacity' => 3,
            'is_active' => true,
            'sort_order' => 1,
        ]);

        $this->actingAs($this->admin)
            ->get('/warehousing/labels?branch='.$this->warehouse->id.'&type=locations&size=large')
            ->assertOk()
            ->assertSee('B-01')
            ->assertSee('A');

        $this->actingAs($this->admin)
            ->get('/warehousing/labels?branch='.$this->warehouse->id.'&type=docks&size=large')
            ->assertOk()
            ->assertSee('Receiving Bay');
    }
}
