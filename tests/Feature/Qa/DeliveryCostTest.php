<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\Driver;
use App\Models\PurchaseOrder;
use App\Models\StockLocationAllocation;
use App\Models\StockTransfer;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\VehicleAssignment;
use App\Models\VehicleFuelEntry;
use App\Models\WarehouseLocation;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;
use Spatie\Permission\Models\Role;

/**
 * QA: delivery costs (Phase 11.6b) — optional cost captured when a PO is
 * received, external carrier cost with payment timing, internal dispatch cost
 * derived from the vehicle fuel log, and the post-receipt putaway prompt.
 */
class DeliveryCostTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function createPo(int $qty = 10, float $cost = 60, ?Branch $branch = null): PurchaseOrder
    {
        $branch ??= $this->warehouse;

        $this->actingAs($this->admin)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $branch->id,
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

    protected function bin(Branch $branch, string $code = 'B-01', ?int $capacity = null): WarehouseLocation
    {
        return WarehouseLocation::create([
            'branch_id' => $branch->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => $code,
            'capacity' => $capacity,
        ]);
    }

    protected function deliveryUser(): User
    {
        Role::firstOrCreate(['name' => 'delivery', 'guard_name' => 'web']);

        $user = User::create([
            'name' => 'QA Delivery Staff',
            'email' => 'qa.delivery@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);

        $user->assignRole('delivery');

        return $user->fresh();
    }

    protected function acceptedTransfer(int $qty = 5): StockTransfer
    {
        $this->actingAs($this->admin)->post(route('stock-transfers.store'), [
            'source_branch_id' => $this->warehouse->id,
            'destination_branch_id' => $this->branch->id,
            'transfer_date' => now()->toDateString(),
            'items' => [['product_id' => $this->productA->id, 'quantity' => $qty]],
        ])->assertRedirect();

        $transfer = StockTransfer::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->actingAs($this->admin)->post(route('stock-transfers.initiate', $transfer))->assertRedirect();
        $this->actingAs($this->admin)->post(route('stock-transfers.approve', $transfer->fresh()))->assertRedirect();

        return $transfer->fresh();
    }

    protected function assign(Vehicle $vehicle, ?string $date = null): VehicleAssignment
    {
        $driver = Driver::create([
            'name' => 'QA Fleet Driver',
            'phone' => '0712345678',
            'is_active' => true,
        ]);

        return VehicleAssignment::create([
            'vehicle_id' => $vehicle->id,
            'driver_id' => $driver->id,
            'assignment_date' => $date ?? now()->toDateString(),
        ]);
    }

    protected function vehicle(?Branch $branch = null, bool $active = true): Vehicle
    {
        return Vehicle::create([
            'branch_id' => $branch?->id,
            'name' => 'QA Van',
            'plate_number' => 'KDA '.uniqid(),
            'type' => Vehicle::TYPE_VAN,
            'is_active' => $active,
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
        $this->assertSame(10, $this->qty($this->productA, $this->warehouse) - 100);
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

    public function test_receipts_in_a_bins_branch_carry_a_putaway_prompt(): void
    {
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse, 'B-01', 40);

        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [])
            ->assertSessionHas('putaway');

        $payload = session('putaway');

        $this->assertSame($this->warehouse->id, $payload['branch_id']);
        $this->assertSame($this->productA->id, $payload['items'][0]['product_id']);
        $this->assertSame(10.0, $payload['items'][0]['quantity']);
        $this->assertSame($bin->id, $payload['bins'][0]['id']);
        $this->assertSame(40, $payload['bins'][0]['free']);
    }

    public function test_receipts_without_bins_skip_the_putaway_prompt(): void
    {
        $this->pack($this->warehouse, 'standard');

        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [])
            ->assertSessionMissing('putaway');
    }

    public function test_putaway_batch_places_received_goods_into_bins(): void
    {
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse, 'B-01', 40);

        $this->actingAs($this->admin)
            ->post(route('warehousing.putaway.batch'), [
                'branch_id' => $this->warehouse->id,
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
        $this->pack($this->warehouse);
        $bin = $this->bin($this->warehouse, 'B-01', 5);

        $this->actingAs($this->admin)
            ->post(route('warehousing.putaway.batch'), [
                'branch_id' => $this->warehouse->id,
                'items' => [[
                    'warehouse_location_id' => $bin->id,
                    'product_id' => $this->productA->id,
                    'quantity' => 8,
                ]],
            ])
            ->assertSessionHasErrors('items');

        $this->assertSame(0, StockLocationAllocation::query()->count());
    }

    public function test_internal_dispatch_names_a_vehicle_and_costs_the_fuel_issued(): void
    {
        $this->pack($this->warehouse, 'standard');
        $vehicle = $this->vehicle($this->warehouse);
        $driver = $this->deliveryUser();
        $transfer = $this->acceptedTransfer(5);
        $this->assign($vehicle);

        VehicleFuelEntry::create([
            'vehicle_id' => $vehicle->id,
            'entry_type' => VehicleFuelEntry::TYPE_TOP_UP,
            'entry_date' => now()->toDateString(),
            'amount' => 1500,
        ]);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'internal',
                'assigned_to_user_id' => $driver->id,
                'vehicle_id' => $vehicle->id,
                'delivery_time' => now()->toDateString(),
            ])
            ->assertRedirect();

        $transfer->refresh();
        $this->assertSame('sent', $transfer->status);
        $this->assertSame($vehicle->id, $transfer->vehicle_id);
        $this->assertNull($transfer->delivery_cost, 'Internal dispatch costs are derived, never entered.');

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('dispatch.data.0.cost', 1500)
                ->where('dispatch.data.0.cost_source', 'fuel')
                ->where('dispatch.data.0.vehicle', fn ($vehicleLabel) => str_contains((string) $vehicleLabel, 'QA Van'))
            );
    }

    public function test_internal_dispatch_rejects_an_inactive_vehicle(): void
    {
        $this->pack($this->warehouse);
        $vehicle = $this->vehicle($this->warehouse, false);
        $driver = $this->deliveryUser();
        $transfer = $this->acceptedTransfer(5);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'internal',
                'assigned_to_user_id' => $driver->id,
                'vehicle_id' => $vehicle->id,
            ])
            ->assertSessionHas('flash.error');

        $this->assertSame('accepted', $transfer->fresh()->status);
    }

    public function test_internal_dispatch_rejects_a_vehicle_from_another_branch(): void
    {
        $this->pack($this->warehouse);
        $vehicle = $this->vehicle($this->branch);
        $driver = $this->deliveryUser();
        $transfer = $this->acceptedTransfer(5);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'internal',
                'assigned_to_user_id' => $driver->id,
                'vehicle_id' => $vehicle->id,
            ])
            ->assertSessionHas('flash.error');

        $this->assertSame('accepted', $transfer->fresh()->status);
    }

    public function test_external_dispatch_stores_carrier_cost_timing_and_paid_flag(): void
    {
        $this->pack($this->warehouse, 'standard');
        $transfer = $this->acceptedTransfer(5);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'external',
                'carrier_name' => 'QA Couriers',
                'delivery_cost' => 800,
                'delivery_payment_timing' => StockTransfer::TIMING_ON_ARRIVAL,
                'delivery_cost_paid' => true,
            ])
            ->assertRedirect();

        $transfer->refresh();
        $this->assertSame('sent', $transfer->status);
        $this->assertEquals(800, (float) $transfer->delivery_cost);
        $this->assertSame(StockTransfer::TIMING_ON_ARRIVAL, $transfer->delivery_payment_timing);
        $this->assertTrue($transfer->delivery_cost_paid);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dispatch.data.0.cost', 800)
                ->where('dispatch.data.0.cost_source', 'carrier')
                ->where('dispatch.data.0.cost_timing_label', 'Paid on arrival')
                ->where('dispatch.data.0.cost_paid', true)
            );
    }

    public function test_external_cost_requires_a_payment_timing(): void
    {
        $this->pack($this->warehouse);
        $transfer = $this->acceptedTransfer(5);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'external',
                'carrier_name' => 'QA Couriers',
                'delivery_cost' => 800,
            ])
            ->assertSessionHas('flash.error');

        $this->assertSame('accepted', $transfer->fresh()->status);
    }

    public function test_external_dispatch_cost_can_be_edited_after_sending(): void
    {
        $this->pack($this->warehouse, 'standard');
        $transfer = $this->acceptedTransfer(5);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'external',
                'carrier_name' => 'QA Couriers',
                'delivery_cost' => 800,
                'delivery_payment_timing' => StockTransfer::TIMING_BEFORE_DEPARTURE,
            ])
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.delivery-cost.update', $transfer->fresh()), [
                'delivery_cost' => 950,
                'delivery_payment_timing' => StockTransfer::TIMING_ON_ARRIVAL,
                'delivery_cost_paid' => true,
            ])
            ->assertRedirect();

        $transfer->refresh();
        $this->assertEquals(950, (float) $transfer->delivery_cost);
        $this->assertSame(StockTransfer::TIMING_ON_ARRIVAL, $transfer->delivery_payment_timing);
        $this->assertTrue($transfer->delivery_cost_paid);
    }

    public function test_internal_dispatch_cost_cannot_be_edited_by_hand(): void
    {
        $this->pack($this->warehouse);
        $vehicle = $this->vehicle($this->warehouse);
        $driver = $this->deliveryUser();
        $transfer = $this->acceptedTransfer(5);
        $this->assign($vehicle);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'internal',
                'assigned_to_user_id' => $driver->id,
                'vehicle_id' => $vehicle->id,
            ])
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.delivery-cost.update', $transfer->fresh()), [
                'delivery_cost' => 500,
            ])
            ->assertSessionHas('error');

        $this->assertNull($transfer->fresh()->delivery_cost);
    }

    public function test_board_totals_delivery_spend_and_unpaid_balances(): void
    {
        $this->pack($this->warehouse, 'standard');

        $po = $this->orderedPo();
        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [
                'delivery_cost' => 500,
                'delivery_cost_paid' => false,
            ])
            ->assertRedirect();

        $transfer = $this->acceptedTransfer(5);
        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'external',
                'carrier_name' => 'QA Couriers',
                'delivery_cost' => 800,
                'delivery_payment_timing' => StockTransfer::TIMING_ON_ARRIVAL,
                'delivery_cost_paid' => true,
            ])
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=overview&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stats.spend_30d', 1300)
                ->where('stats.spend_unpaid', 500)
            );
    }
}
