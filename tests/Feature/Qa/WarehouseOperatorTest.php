<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\DockBooking;
use App\Models\Driver;
use App\Models\StockTransfer;
use App\Models\Vehicle;
use App\Models\VehicleAssignment;
use App\Models\WarehouseDock;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the warehousing board's dispatch operator (Phase 11.7/11.8) — create and
 * approve in place, send with delivery details, confirm the destination receives.
 */
class WarehouseOperatorTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function vehicleWithDriver(): array
    {
        $vehicle = Vehicle::create([
            'name' => 'QA Operator Van',
            'plate_number' => 'KDO 450X',
            'type' => Vehicle::TYPE_VAN,
            'is_active' => true,
        ]);

        $driver = Driver::create([
            'name' => 'QA Operator Driver',
            'phone' => '0711111111',
            'is_active' => true,
        ]);

        VehicleAssignment::create([
            'vehicle_id' => $vehicle->id,
            'driver_id' => $driver->id,
            'assignment_date' => now()->toDateString(),
        ]);

        return [$vehicle, $driver];
    }

    protected function boardDispatch(int $qty = 4): StockTransfer
    {
        $this->actingAs($this->admin)
            ->post('/stock-transfers', [
                'source_branch_id' => $this->warehouse->id,
                'destination_branch_id' => $this->branch->id,
                'transfer_date' => now()->toDateString(),
                'items' => [['product_id' => $this->productA->id, 'quantity' => $qty]],
                'auto_approve' => true,
                'from_warehousing' => true,
            ])
            ->assertRedirect('/warehousing?tab=dispatch&branch='.$this->warehouse->id);

        return StockTransfer::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    public function test_board_creates_and_approves_a_dispatch_in_place(): void
    {
        $this->pack($this->warehouse);

        $transfer = $this->boardDispatch(4);

        $this->assertSame('accepted', $transfer->status);
        $this->assertSame('approved', $transfer->approved_status);
        $this->assertSame($this->admin->id, $transfer->approved_by_id);
        $this->assertNotNull($transfer->approved_at);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->has('operator.products')
                ->has('operator.vehicles')
                ->has('operator.destinationBranches')
                ->where('dispatch.data.0.reference', $transfer->reference)
                ->where('dispatch.data.0.status', 'accepted')
                ->where('dispatch.data.0.items_count', 1)
                ->where('dispatch.data.0.items.0.product', 'QA Widget A')
                ->where('dispatch.data.0.items.0.quantity', 4)
            );
    }

    public function test_board_sends_with_a_fleet_vehicle_and_the_destination_receives(): void
    {
        $this->pack($this->warehouse, 'standard');
        $this->pack($this->branch);
        [$vehicle, $driver] = $this->vehicleWithDriver();

        $transfer = $this->boardDispatch(4);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'internal',
                'vehicle_id' => $vehicle->id,
                'delivery_time' => now()->toDateString(),
            ])
            ->assertRedirect();

        $transfer->refresh();
        $this->assertSame('sent', $transfer->status);
        $this->assertSame($driver->id, $transfer->driver_id);

        $before = $this->qty($this->productA, $this->branch);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.receive', $transfer->fresh()))
            ->assertRedirect();

        $this->assertSame('received', $transfer->fresh()->status);
        $this->assertSame($before + 4, $this->qty($this->productA, $this->branch));
    }

    public function test_receiving_a_transfer_completes_its_dock_booking(): void
    {
        $this->pack($this->warehouse, 'standard');

        $transfer = $this->boardDispatch(2);
        $dock = WarehouseDock::create(['branch_id' => $this->warehouse->id, 'name' => 'QA Transfer Bay']);

        $booking = DockBooking::create([
            'branch_id' => $this->warehouse->id,
            'warehouse_dock_id' => $dock->id,
            'direction' => DockBooking::DIRECTION_OUTBOUND,
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addHour(),
            'status' => DockBooking::STATUS_CHECKED_IN,
            'stock_transfer_id' => $transfer->id,
            'created_by_id' => $this->admin->id,
        ]);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'external',
                'carrier_name' => 'QA Boda',
            ])
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.receive', $transfer->fresh()))
            ->assertRedirect();

        $this->assertSame(DockBooking::STATUS_COMPLETED, $booking->fresh()->status);
    }

    public function test_board_send_records_an_external_carrier_cost(): void
    {
        $this->pack($this->warehouse, 'standard');

        $transfer = $this->boardDispatch(2);

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'external',
                'carrier_name' => 'QA Boda',
                'delivery_cost' => 300,
                'delivery_payment_timing' => StockTransfer::TIMING_BEFORE_DEPARTURE,
                'delivery_cost_paid' => true,
            ])
            ->assertRedirect();

        $transfer->refresh();
        $this->assertSame('sent', $transfer->status);
        $this->assertNull($transfer->driver_id);
        $this->assertEquals(300, (float) $transfer->delivery_cost);
    }
}
