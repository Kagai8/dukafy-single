<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\Driver;
use App\Models\StockTransfer;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\VehicleAssignment;
use App\Models\VehicleFuelEntry;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: fleet vehicles, drivers, daily assignments and fuel accounting — money
 * issued as start amounts/top-ups minus change brought back (Phase 11.6a/11.7).
 */
class FleetTest extends QaTestCase
{
    protected function vehicle(array $attributes = []): Vehicle
    {
        return Vehicle::create(array_merge([
            'name' => 'QA Truck',
            'plate_number' => 'KDA 001A',
            'type' => 'truck',
            'is_active' => true,
        ], $attributes));
    }

    protected function driver(array $attributes = []): Driver
    {
        return Driver::create(array_merge([
            'name' => 'QA Driver',
            'phone' => '0712000000',
            'is_active' => true,
        ], $attributes));
    }

    protected function assign(Vehicle $vehicle, ?string $date = null, ?Driver $driver = null): VehicleAssignment
    {
        $driver ??= $this->driver(['name' => 'QA Driver '.uniqid(), 'phone' => '07'.random_int(10000000, 99999999)]);

        return VehicleAssignment::create([
            'vehicle_id' => $vehicle->id,
            'driver_id' => $driver->id,
            'assignment_date' => $date ?? now()->toDateString(),
        ]);
    }

    protected function fuel(Vehicle $vehicle, string $type, float $amount, ?string $date = null, array $extra = []): VehicleFuelEntry
    {
        return VehicleFuelEntry::create(array_merge([
            'vehicle_id' => $vehicle->id,
            'entry_type' => $type,
            'entry_date' => $date ?? now()->toDateString(),
            'amount' => $amount,
            'user_id' => $this->admin->id,
        ], $extra));
    }

    protected function branchUser(string $email = 'qa.fleet@example.test', array $permissions = ['access-fleet']): User
    {
        $user = User::create([
            'name' => 'QA Dispatcher',
            'email' => $email,
            'password' => Hash::make('password'),
            'branch_id' => $this->branch->id,
        ]);

        $user->givePermissionTo($permissions);

        return $user->fresh();
    }

    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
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

    public function test_fleet_board_lists_vehicles_drivers_assignments_and_fuel_cost(): void
    {
        $vehicle = $this->vehicle();
        $driver = $this->driver();

        VehicleAssignment::create([
            'vehicle_id' => $vehicle->id,
            'driver_id' => $driver->id,
            'assignment_date' => now()->toDateString(),
        ]);

        $this->fuel($vehicle, VehicleFuelEntry::TYPE_START_AMOUNT, 5000, null, [
            'paid_via' => 'cash',
            'receipt_number' => 'RC-100',
        ]);
        $this->fuel($vehicle, VehicleFuelEntry::TYPE_CHANGE, 500);

        $this->actingAs($this->admin)
            ->get('/fleet')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('fleet/index')
                ->where('tab', 'vehicles')
                ->where('vehicles.0.name', 'QA Truck')
                ->where('vehicles.0.driver_today', 'QA Driver')
                ->where('vehicles.0.fuel_out', fn ($value) => (float) $value === 5000.0)
                ->where('vehicles.0.fuel_returned', fn ($value) => (float) $value === 500.0)
                ->where('vehicles.0.fuel_cost', fn ($value) => (float) $value === 4500.0)
                ->where('drivers.0.name', 'QA Driver')
                ->where('drivers.0.vehicle_today', 'QA Truck')
                ->where('assignments.0.is_today', true)
                ->where('fuelEntries.0.entry_type', VehicleFuelEntry::TYPE_CHANGE)
                ->where('stats.assignments_today', 1)
                ->where('stats.fuel_cost', fn ($value) => (float) $value === 4500.0)
            );
    }

    public function test_vehicle_management_is_permission_and_branch_scoped(): void
    {
        $dispatcher = $this->branchUser();

        $payload = [
            'branch_id' => $this->branch->id,
            'name' => 'Nakuru Van',
            'plate_number' => 'KDN 900B',
            'type' => 'van',
        ];

        $this->actingAs($dispatcher)
            ->post('/fleet/vehicles', $payload)
            ->assertForbidden();

        $dispatcher->givePermissionTo('manage-fleet');

        $this->actingAs($dispatcher->fresh())
            ->post('/fleet/vehicles', $payload)
            ->assertSessionHasNoErrors();

        $this->assertDatabaseHas('vehicles', [
            'name' => 'Nakuru Van',
            'branch_id' => $this->branch->id,
        ]);

        // Another branch and the company fleet are out of scope.
        $this->actingAs($dispatcher->fresh())
            ->post('/fleet/vehicles', [
                'branch_id' => $this->warehouse->id,
                'name' => 'Warehouse Truck',
                'plate_number' => 'KDA 777C',
                'type' => 'truck',
            ])
            ->assertSessionHasErrors('branch_id');

        $this->actingAs($dispatcher->fresh())
            ->post('/fleet/vehicles', [
                'branch_id' => null,
                'name' => 'Company Truck',
                'plate_number' => 'KDA 888D',
                'type' => 'truck',
            ])
            ->assertSessionHasErrors('branch_id');

        // Plates are unique across the fleet.
        $this->actingAs($dispatcher->fresh())
            ->post('/fleet/vehicles', $payload)
            ->assertSessionHasErrors('plate_number');

        // A company-fleet vehicle cannot be edited from a branch.
        $companyVehicle = $this->vehicle(['name' => 'Company Lorry', 'plate_number' => 'KDA 555E']);

        $this->actingAs($dispatcher->fresh())
            ->put('/fleet/vehicles/'.$companyVehicle->id, [
                'name' => 'Renamed',
                'plate_number' => 'KDA 555E',
                'type' => 'truck',
            ])
            ->assertForbidden();
    }

    public function test_vehicles_and_drivers_with_history_cannot_be_deleted(): void
    {
        $vehicle = $this->vehicle();
        $driver = $this->driver();

        VehicleAssignment::create([
            'vehicle_id' => $vehicle->id,
            'driver_id' => $driver->id,
            'assignment_date' => now()->toDateString(),
        ]);

        $this->actingAs($this->admin)
            ->delete('/fleet/vehicles/'.$vehicle->id)
            ->assertSessionHas('error');

        $this->actingAs($this->admin)
            ->delete('/fleet/drivers/'.$driver->id)
            ->assertSessionHas('error');

        $this->assertDatabaseHas('vehicles', ['id' => $vehicle->id]);
        $this->assertDatabaseHas('drivers', ['id' => $driver->id]);

        // A fresh vehicle with no history deletes normally.
        $spare = $this->vehicle(['name' => 'Spare', 'plate_number' => 'KDA 222Z']);

        $this->actingAs($this->admin)
            ->delete('/fleet/vehicles/'.$spare->id)
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('vehicles', ['id' => $spare->id]);
    }

    public function test_bulk_delete_removes_only_records_without_history(): void
    {
        $spare = $this->vehicle(['name' => 'Spare One', 'plate_number' => 'KDA 101A']);
        $busy = $this->vehicle(['name' => 'Busy Truck', 'plate_number' => 'KDA 102B']);
        $assignment = $this->assign($busy);

        $freeDriver = $this->driver(['name' => 'Free Driver', 'phone' => '0700000001']);
        $busyDriver = $assignment->driver;

        $this->actingAs($this->admin)
            ->post('/fleet/bulk-delete', [
                'type' => 'vehicles',
                'ids' => [$spare->id, $busy->id],
            ])
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('vehicles', ['id' => $spare->id]);
        $this->assertDatabaseHas('vehicles', ['id' => $busy->id]);

        $this->actingAs($this->admin)
            ->post('/fleet/bulk-delete', [
                'type' => 'drivers',
                'ids' => [$freeDriver->id, $busyDriver->id],
            ])
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('drivers', ['id' => $freeDriver->id]);
        $this->assertDatabaseHas('drivers', ['id' => $busyDriver->id]);

        $this->actingAs($this->admin)
            ->post('/fleet/bulk-delete', [
                'type' => 'assignments',
                'ids' => [$assignment->id],
            ])
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('vehicle_assignments', ['id' => $assignment->id]);

        // Selection with nothing removable reports an error instead of a no-op.
        $this->actingAs($this->admin)
            ->post('/fleet/bulk-delete', [
                'type' => 'assignments',
                'ids' => [$assignment->id],
            ])
            ->assertSessionHas('error');
    }

    public function test_bulk_fuel_removal_also_forgets_the_linked_expense(): void
    {
        $vehicle = $this->vehicle(['branch_id' => $this->branch->id]);
        $this->assign($vehicle);

        $entry = $this->fuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 1500, null, [
            'paid_via' => 'cash',
        ]);
        \App\Support\ExpenseLedger::syncFuelEntry($entry);

        $this->assertDatabaseHas('expenses', [
            'source_type' => 'fuel_entry',
            'source_id' => $entry->id,
            'deleted_at' => null,
        ]);

        $this->actingAs($this->admin)
            ->post('/fleet/bulk-delete', [
                'type' => 'fuel',
                'ids' => [$entry->id],
            ])
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('vehicle_fuel_entries', ['id' => $entry->id]);
        $this->assertSoftDeleted('expenses', [
            'source_type' => 'fuel_entry',
            'source_id' => $entry->id,
        ]);
    }

    public function test_bulk_delete_enforces_the_permission_of_the_record_type(): void
    {
        $vehicle = $this->vehicle(['branch_id' => $this->branch->id]);
        $this->assign($vehicle);

        $entry = $this->fuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 700);

        $logOnly = $this->branchUser('qa.fleet.bulk.log@example.test', ['access-fleet', 'log-fuel']);

        $this->actingAs($logOnly)
            ->post('/fleet/bulk-delete', [
                'type' => 'vehicles',
                'ids' => [$vehicle->id],
            ])
            ->assertForbidden();

        $this->actingAs($logOnly)
            ->post('/fleet/bulk-delete', [
                'type' => 'fuel',
                'ids' => [$entry->id],
            ])
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('vehicle_fuel_entries', ['id' => $entry->id]);
    }

    public function test_assignments_enforce_one_vehicle_and_one_driver_per_day(): void
    {
        $truck = $this->vehicle();
        $van = $this->vehicle(['name' => 'QA Van', 'plate_number' => 'KDA 002B', 'type' => 'van']);
        $first = $this->driver();
        $second = $this->driver(['name' => 'QA Second Driver', 'phone' => '0722000000']);

        $today = now()->toDateString();

        $this->actingAs($this->admin)
            ->post('/fleet/assignments', [
                'vehicle_id' => $truck->id,
                'driver_id' => $first->id,
                'assignment_date' => $today,
            ])
            ->assertSessionHasNoErrors();

        // Same vehicle, same day.
        $this->actingAs($this->admin)
            ->post('/fleet/assignments', [
                'vehicle_id' => $truck->id,
                'driver_id' => $second->id,
                'assignment_date' => $today,
            ])
            ->assertSessionHasErrors('assignment_date');

        // Same driver, second vehicle, same day.
        $this->actingAs($this->admin)
            ->post('/fleet/assignments', [
                'vehicle_id' => $van->id,
                'driver_id' => $first->id,
                'assignment_date' => $today,
            ])
            ->assertSessionHasErrors('driver_id');

        // Inactive vehicle and inactive driver are rejected.
        $parked = $this->vehicle(['name' => 'Parked', 'plate_number' => 'KDA 333P', 'is_active' => false]);

        $this->actingAs($this->admin)
            ->post('/fleet/assignments', [
                'vehicle_id' => $parked->id,
                'driver_id' => $second->id,
                'assignment_date' => $today,
            ])
            ->assertSessionHasErrors('vehicle_id');

        $retired = $this->driver(['name' => 'Retired', 'phone' => '0733000000', 'is_active' => false]);

        $this->actingAs($this->admin)
            ->post('/fleet/assignments', [
                'vehicle_id' => $van->id,
                'driver_id' => $retired->id,
                'assignment_date' => $today,
            ])
            ->assertSessionHasErrors('driver_id');

        // The existing assignment can be removed.
        $assignment = VehicleAssignment::query()->firstOrFail();

        $this->actingAs($this->admin)
            ->delete('/fleet/assignments/'.$assignment->id)
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('vehicle_assignments', ['id' => $assignment->id]);
    }

    public function test_fuel_logging_requires_an_assigned_driver_on_that_day(): void
    {
        $vehicle = $this->vehicle();

        $this->actingAs($this->admin)
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => 'start_amount',
                'entry_date' => now()->toDateString(),
                'amount' => 5000,
            ])
            ->assertSessionHasErrors('entry_date');

        $this->assertDatabaseCount('vehicle_fuel_entries', 0);

        $this->assign($vehicle);

        $this->actingAs($this->admin)
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => 'start_amount',
                'entry_date' => now()->toDateString(),
                'amount' => 5000,
                'paid_via' => 'mpesa',
                'receipt_number' => 'MPESA-8842',
            ])
            ->assertSessionHasNoErrors();

        $entry = VehicleFuelEntry::query()->firstOrFail();
        $this->assertSame('mpesa', $entry->paid_via);
        $this->assertSame('MPESA-8842', $entry->receipt_number);
    }

    public function test_change_entries_return_money_and_clear_payment_fields(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);

        $this->actingAs($this->admin)
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => 'change',
                'entry_date' => now()->toDateString(),
                'amount' => 500,
                'paid_via' => 'cash',
            ])
            ->assertSessionHasNoErrors();

        $entry = VehicleFuelEntry::query()->firstOrFail();
        $this->assertSame(VehicleFuelEntry::TYPE_CHANGE, $entry->entry_type);
        $this->assertNull($entry->paid_via, 'Change received never records a payment method.');
    }

    public function test_fuel_cost_is_issued_minus_change_and_the_log_filters(): void
    {
        $vehicle = $this->vehicle();
        $other = $this->vehicle(['name' => 'QA Bike', 'plate_number' => 'KDA 909Q', 'type' => 'motorcycle']);
        $this->assign($vehicle);

        $threeDaysAgo = now()->subDays(3)->toDateString();

        $this->fuel($vehicle, VehicleFuelEntry::TYPE_START_AMOUNT, 5000);
        $this->fuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 2000);
        $this->fuel($vehicle, VehicleFuelEntry::TYPE_CHANGE, 500);

        $this->fuel($vehicle, VehicleFuelEntry::TYPE_START_AMOUNT, 3000, $threeDaysAgo);
        $this->fuel($other, VehicleFuelEntry::TYPE_CHANGE, 200, $threeDaysAgo);

        // 5,000 + 2,000 - 500 on the day; 3,000 three days ago.
        $this->actingAs($this->admin)
            ->get('/fleet?tab=fuel')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('vehicles', fn ($rows) => (float) collect($rows)->firstWhere('name', 'QA Truck')['fuel_cost'] === 9500.0)
            );

        // Filter to change entries within the last four days for this vehicle.
        $this->actingAs($this->admin)
            ->get('/fleet?tab=fuel&fuel_vehicle='.$vehicle->id.'&fuel_type=change&fuel_from='.$threeDaysAgo)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('fuelEntries', fn ($rows) => collect($rows)->pluck('entry_type')->unique()->values()->all() === [VehicleFuelEntry::TYPE_CHANGE])
                ->where('fuelEntries', fn ($rows) => collect($rows)->every(fn ($row) => $row['vehicle_id'] === $vehicle->id))
                ->where('filters.fuel_type', 'change')
                ->where('filters.fuel_vehicle', $vehicle->id)
            );
    }

    public function test_fuel_odometer_cannot_go_back(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);

        $this->actingAs($this->admin)
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => 'top_up',
                'entry_date' => now()->toDateString(),
                'amount' => 5000,
                'odometer' => 1000,
            ])
            ->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => 'top_up',
                'entry_date' => now()->toDateString(),
                'amount' => 800,
                'odometer' => 900,
            ])
            ->assertSessionHasErrors('odometer');
    }

    public function test_fuel_logging_requires_the_log_fuel_permission(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);
        $dispatcher = $this->branchUser('qa.fleet.fuel@example.test');

        $this->actingAs($dispatcher)
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => 'top_up',
                'entry_date' => now()->toDateString(),
                'amount' => 500,
            ])
            ->assertForbidden();

        $dispatcher->givePermissionTo('log-fuel');

        $this->actingAs($dispatcher->fresh())
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => 'top_up',
                'entry_date' => now()->toDateString(),
                'amount' => 500,
            ])
            ->assertSessionHasNoErrors();

        $this->assertDatabaseHas('vehicle_fuel_entries', [
            'vehicle_id' => $vehicle->id,
            'entry_type' => VehicleFuelEntry::TYPE_TOP_UP,
            'user_id' => $dispatcher->id,
        ]);
    }

    public function test_internal_dispatch_links_the_days_fleet_driver_and_costs_the_net_fuel(): void
    {
        $this->pack($this->warehouse, 'standard');
        $vehicle = $this->vehicle();
        $assignment = $this->assign($vehicle);
        $transfer = $this->acceptedTransfer(5);

        $this->fuel($vehicle, VehicleFuelEntry::TYPE_START_AMOUNT, 5000);
        $this->fuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 2000);
        $this->fuel($vehicle, VehicleFuelEntry::TYPE_CHANGE, 500);

        // The board sends with the fleet vehicle only — no login driver.
        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'internal',
                'vehicle_id' => $vehicle->id,
                'delivery_time' => now()->toDateString(),
            ])
            ->assertRedirect();

        $transfer->refresh();
        $this->assertSame('sent', $transfer->status);
        $this->assertNull($transfer->assigned_to_user_id);
        $this->assertSame($assignment->driver_id, $transfer->driver_id);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=dispatch&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('dispatch.data.0.cost', 6500)
                ->where('dispatch.data.0.cost_source', 'fuel')
                ->where('dispatch.data.0.driver', $assignment->driver->name)
            );

        // Fleet vouches: one dispatch served by the vehicle and the driver.
        $this->actingAs($this->admin)
            ->get('/fleet')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('vehicles', fn ($rows) => collect($rows)->firstWhere('name', 'QA Truck')['dispatches_30d'] === 1)
                ->where('drivers', fn ($rows) => collect($rows)->firstWhere('id', $assignment->driver_id)['dispatches_30d'] === 1)
            );
    }

    public function test_internal_dispatch_rejects_a_vehicle_without_a_driver_that_day(): void
    {
        $this->pack($this->warehouse);
        $vehicle = $this->vehicle();
        $transfer = $this->acceptedTransfer(5);
        $this->assign($vehicle, now()->subDay()->toDateString());

        $this->actingAs($this->admin)
            ->post(route('stock-transfers.send', $transfer), [
                'delivery_type' => 'internal',
                'vehicle_id' => $vehicle->id,
            ])
            ->assertSessionHas('flash.error');

        $this->assertSame('accepted', $transfer->fresh()->status);
    }

    public function test_branch_users_see_the_company_fleet_and_their_own_branch_only(): void
    {
        $this->vehicle(['name' => 'Company Truck', 'plate_number' => 'KDA 111A']);
        $this->vehicle([
            'name' => 'Nakuru Van',
            'plate_number' => 'KDA 222B',
            'branch_id' => $this->branch->id,
        ]);
        $this->vehicle([
            'name' => 'Warehouse Truck',
            'plate_number' => 'KDA 333C',
            'branch_id' => $this->warehouse->id,
        ]);

        $dispatcher = $this->branchUser('qa.fleet.scope@example.test');

        $this->actingAs($dispatcher)
            ->get('/fleet')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('vehicles', fn ($vehicles) => collect($vehicles)->pluck('name')->sort()->values()->all() === ['Company Truck', 'Nakuru Van'])
            );

        // A user without the module permission cannot open the board.
        $outsider = User::create([
            'name' => 'QA Outsider',
            'email' => 'qa.fleet.outsider@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->branch->id,
        ]);

        $this->actingAs($outsider)
            ->get('/fleet')
            ->assertForbidden();
    }
}
