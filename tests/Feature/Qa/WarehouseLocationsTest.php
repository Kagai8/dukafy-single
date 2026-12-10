<?php

namespace Tests\Feature\Qa;

use App\Models\StockAdjustment;
use App\Models\StockLocationAllocation;
use App\Models\User;
use App\Models\WarehouseLocation;
use App\Support\StockLedger;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: warehouse locations, putaway, release and the bin/stock reconciliation
 * that keeps allocations under `stocks.current_stock` (Phase 11).
 */
class WarehouseLocationsTest extends QaTestCase
{
    protected function zone(string $code = 'A'): WarehouseLocation
    {
        return WarehouseLocation::create([
            'kind' => WarehouseLocation::KIND_ZONE,
            'code' => $code,
            'name' => $code,
        ]);
    }

    protected function rack(WarehouseLocation $zone, string $code = 'R1'): WarehouseLocation
    {
        return WarehouseLocation::create([
            'parent_id' => $zone->id,
            'kind' => WarehouseLocation::KIND_RACK,
            'code' => $code,
            'name' => $code,
        ]);
    }

    protected function bin(?WarehouseLocation $parent, string $code = 'B-01', ?int $capacity = null): WarehouseLocation
    {
        return WarehouseLocation::create([
            'parent_id' => $parent?->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => $code,
            'name' => $code,
            'capacity' => $capacity,
        ]);
    }

    protected function putAway(WarehouseLocation $bin, int $quantity, ?int $productId = null)
    {
        return $this->actingAs($this->admin)->post('/warehousing/putaway', [
            'warehouse_location_id' => $bin->id,
            'product_id' => $productId ?? $this->productA->id,
            'quantity' => $quantity,
        ]);
    }

    public function test_locations_tab_lists_the_tree_bins_and_unassigned_stock(): void
    {
        $zone = $this->zone();
        $rack = $this->rack($zone);
        $bin = $this->bin($rack, 'B-01', 40);

        $this->putAway($bin, 30)->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=locations')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('locations.zones.0.code', 'A')
                ->where('locations.zones.0.racks.0.code', 'R1')
                ->where('locations.zones.0.racks.0.bins.0.code', 'B-01')
                ->where('locations.zones.0.racks.0.bins.0.used', 30)
                ->where('locations.zones.0.racks.0.bins.0.free', 10)
                ->where('locations.zones.0.racks.0.bins.0.allocations.0.quantity', 30)
                ->where('locations.summary.zones', 1)
                ->where('locations.summary.bins', 1)
                ->where('locations.summary.unassigned_units', 120)
                ->where('locations.products.0.product_id', $this->productA->id)
                ->where('locations.products.0.unassigned', 70)
            );
    }

    public function test_locations_can_only_be_managed_by_entitled_users_with_the_permission(): void
    {
        $storekeeper = User::create([
            'name' => 'QA Storekeeper',
            'email' => 'qa.storekeeper.locations@example.test',
            'password' => Hash::make('password'),
        ]);

        // No permission at all.
        $this->actingAs($storekeeper)
            ->post('/warehousing/locations', [
                'kind' => 'zone',
                'code' => 'A',
            ])
            ->assertForbidden();

        // The location permission is enough.
        $storekeeper->givePermissionTo('manage-warehouse-locations');

        $this->actingAs($storekeeper->fresh())
            ->post('/warehousing/locations', [
                'kind' => 'zone',
                'code' => 'A',
            ])
            ->assertSessionHasNoErrors();

        $this->assertDatabaseHas('warehouse_locations', [
            'kind' => 'zone',
            'code' => 'A',
        ]);
    }

    public function test_zone_rack_bin_hierarchy_is_validated(): void
    {
        $zone = $this->zone();

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => 'rack',
                'code' => 'R9',
            ])
            ->assertSessionHasErrors('parent_id');

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => 'rack',
                'parent_id' => 999999,
                'code' => 'R9',
            ])
            ->assertSessionHasErrors('parent_id');

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => 'rack',
                'parent_id' => $zone->id,
                'code' => 'R1',
            ])
            ->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => 'zone',
                'code' => 'B',
                'parent_id' => $zone->id,
            ])
            ->assertSessionHasErrors('parent_id');
    }

    public function test_putaway_cannot_exceed_unassigned_stock_or_bin_capacity(): void
    {
        $zone = $this->zone();
        $bin = $this->bin($zone, 'B-01', 4);

        $this->putAway($bin, 101)
            ->assertSessionHasErrors('quantity');

        $this->putAway($bin, 5)
            ->assertSessionHasErrors('warehouse_location_id');

        $this->putAway($bin, 4)
            ->assertSessionHasNoErrors();

        $this->assertSame(4, (int) StockLocationAllocation::query()
            ->where('warehouse_location_id', $bin->id)
            ->sum('quantity'));

        $this->putAway($bin, 96)
            ->assertSessionHasErrors('warehouse_location_id');
    }

    public function test_stock_decreases_trim_bin_allocations_oldest_first(): void
    {
        $zone = $this->zone();
        $first = $this->bin($zone, 'B-01', 50);
        $second = $this->bin($zone, 'B-02', 50);

        $this->putAway($first, 20)->assertSessionHasNoErrors();
        $this->putAway($second, 20)->assertSessionHasNoErrors();

        // A sale or adjustment takes the stock line down to 25 units.
        $this->stockAt($this->productA, 25);

        $allocations = StockLocationAllocation::query()
            ->where('product_id', $this->productA->id)
            ->get();

        $this->assertSame(25, (int) $allocations->sum('quantity'));
        // The oldest bin gives the units up first, keeping its remainder.
        $this->assertSame(5, (int) $allocations->firstWhere('warehouse_location_id', $first->id)?->quantity);
        $this->assertSame(20, (int) $allocations->firstWhere('warehouse_location_id', $second->id)?->quantity);
    }

    public function test_release_moves_stock_back_to_unassigned(): void
    {
        $zone = $this->zone();
        $bin = $this->bin($zone, 'B-01', 50);

        $this->putAway($bin, 40)->assertSessionHasNoErrors();

        $allocation = StockLocationAllocation::query()
            ->where('warehouse_location_id', $bin->id)
            ->firstOrFail();

        $this->actingAs($this->admin)
            ->post('/warehousing/putaway/release', [
                'allocation_id' => $allocation->id,
                'quantity' => 40,
            ])
            ->assertSessionHasNoErrors();

        $this->assertDatabaseMissing('stock_location_allocations', [
            'id' => $allocation->id,
        ]);

        // The stock never moved; the 40 units are unassigned again.
        $this->assertSame(100, $this->qty($this->productA));

        $this->putAway($bin, 40)->assertSessionHasNoErrors();
    }

    public function test_putaway_and_release_require_their_permissions(): void
    {
        $zone = $this->zone();
        $bin = $this->bin($zone, 'B-01', 50);

        $runner = User::create([
            'name' => 'QA Warehouse Runner',
            'email' => 'qa.runner@example.test',
            'password' => Hash::make('password'),
        ]);
        $runner->givePermissionTo('access-warehousing');

        $this->actingAs($runner->fresh())
            ->post('/warehousing/putaway', [
                'warehouse_location_id' => $bin->id,
                'product_id' => $this->productA->id,
                'quantity' => 5,
            ])
            ->assertForbidden();

        $runner->givePermissionTo('perform-putaway');

        $this->actingAs($runner->fresh())
            ->post('/warehousing/putaway', [
                'warehouse_location_id' => $bin->id,
                'product_id' => $this->productA->id,
                'quantity' => 5,
            ])
            ->assertSessionHasNoErrors();
    }

    public function test_a_bin_holding_stock_cannot_be_deleted(): void
    {
        $zone = $this->zone();
        $bin = $this->bin($zone, 'B-01', 50);

        $this->putAway($bin, 5)->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->delete('/warehousing/locations/'.$bin->id)
            ->assertSessionHas('error');

        $this->assertDatabaseHas('warehouse_locations', ['id' => $bin->id]);

        // A zone with children is protected too.
        $this->actingAs($this->admin)
            ->delete('/warehousing/locations/'.$zone->id)
            ->assertSessionHas('error');

        $this->assertDatabaseHas('warehouse_locations', ['id' => $zone->id]);
    }

    public function test_bin_must_sit_inside_a_zone_or_rack(): void
    {
        $zone = $this->zone();

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => 'bin',
                'code' => 'B-ORPHAN',
            ])
            ->assertSessionHasErrors('parent_id');

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => 'bin',
                'parent_id' => $zone->id,
                'code' => 'B-01',
            ])
            ->assertSessionHasNoErrors();
    }

    public function test_editing_a_location_keeps_it_on_the_map(): void
    {
        $zone = $this->zone();
        $rack = $this->rack($zone);
        $bin = $this->bin($rack, 'B-01', 40);

        // The editor always submits the current parent, so a rename stays put.
        $this->actingAs($this->admin)
            ->put('/warehousing/locations/'.$bin->id, [
                'kind' => 'bin',
                'parent_id' => $rack->id,
                'code' => 'B-02',
                'is_active' => true,
            ])
            ->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->put('/warehousing/locations/'.$rack->id, [
                'kind' => 'rack',
                'parent_id' => $zone->id,
                'code' => 'R2',
                'is_active' => true,
            ])
            ->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=locations')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('locations.zones.0.racks.0.code', 'R2')
                ->where('locations.zones.0.racks.0.bins.0.code', 'B-02')
                ->where('locations.orphan_bins', [])
            );
    }

    public function test_a_bin_that_lost_its_parent_is_still_shown(): void
    {
        $this->zone();
        $orphan = $this->bin(null, 'B-LOST', 20);

        $this->putAway($orphan, 5)->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=locations')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('locations.orphan_bins.0.code', 'B-LOST')
                ->where('locations.orphan_bins.0.used', 5)
                ->where('locations.products.0.placed', 5)
            );
    }

    public function test_bin_stock_moves_between_bins_and_is_recorded_in_history(): void
    {
        $zone = $this->zone();
        $from = $this->bin($zone, 'B-01', 50);
        $to = $this->bin($zone, 'B-02', 50);

        $this->putAway($from, 10)->assertSessionHasNoErrors();

        $allocation = StockLocationAllocation::query()
            ->where('warehouse_location_id', $from->id)
            ->firstOrFail();

        $this->actingAs($this->admin)
            ->post('/warehousing/putaway/move', [
                'allocation_id' => $allocation->id,
                'warehouse_location_id' => $to->id,
                'quantity' => 4,
            ])
            ->assertSessionHasNoErrors();

        $this->assertSame(6, (int) StockLocationAllocation::query()
            ->where('warehouse_location_id', $from->id)->sum('quantity'));
        $this->assertSame(4, (int) StockLocationAllocation::query()
            ->where('warehouse_location_id', $to->id)->sum('quantity'));

        // The stock line is untouched; only the placement changed.
        $this->assertSame(100, $this->qty($this->productA));

        $notes = (string) StockAdjustment::withoutGlobalScopes()
            ->where('movement_type', StockLedger::RELOCATION)
            ->latest('id')
            ->value('notes');

        $this->assertStringContainsString('B-01', $notes);
        $this->assertStringContainsString('B-02', $notes);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=history&movement=relocation')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stockHistory.total', 2)
                ->where('stockHistory.data.0.movement_label', 'Bin movement')
                ->where('stockHistory.data.0.change', 0)
                ->where('stockHistory.data.0.old_stock', 100)
                ->where('stockHistory.data.0.new_stock', 100)
                ->where('stockHistory.data.0.notes', fn ($text) => str_contains((string) $text, 'B-02'))
            );

        // Bin moves are placement trail, not manual adjustments.
        $this->actingAs($this->admin)
            ->get('/stock-adjustments')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('adjustments.total', 0));
    }

    public function test_move_checks_the_source_quantity_and_destination_capacity(): void
    {
        $zone = $this->zone();
        $from = $this->bin($zone, 'B-01', 50);
        $small = $this->bin($zone, 'B-02', 4);

        $this->putAway($from, 10)->assertSessionHasNoErrors();

        $allocation = StockLocationAllocation::query()
            ->where('warehouse_location_id', $from->id)
            ->firstOrFail();

        $this->actingAs($this->admin)
            ->post('/warehousing/putaway/move', [
                'allocation_id' => $allocation->id,
                'warehouse_location_id' => $small->id,
                'quantity' => 11,
            ])
            ->assertSessionHasErrors('quantity');

        $this->actingAs($this->admin)
            ->post('/warehousing/putaway/move', [
                'allocation_id' => $allocation->id,
                'warehouse_location_id' => $small->id,
                'quantity' => 5,
            ])
            ->assertSessionHasErrors('warehouse_location_id');

        $this->assertSame(10, (int) StockLocationAllocation::query()
            ->where('warehouse_location_id', $from->id)->sum('quantity'));
    }

    public function test_location_references_are_uppercased_and_unique_case_insensitively(): void
    {
        $zone = $this->zone('A');

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => WarehouseLocation::KIND_BIN,
                'parent_id' => $zone->id,
                'code' => 'b-01',
            ])
            ->assertSessionHasNoErrors();

        $this->assertSame(
            'B-01',
            WarehouseLocation::query()
                ->where('kind', WarehouseLocation::KIND_BIN)
                ->firstOrFail()
                ->code
        );

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => WarehouseLocation::KIND_BIN,
                'parent_id' => $zone->id,
                'code' => 'B-01',
            ])
            ->assertSessionHasErrors('code');

        // Legacy rows saved before normalisation may hold lowercase references.
        WarehouseLocation::create([
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => 'b-02',
            'name' => 'b-02',
        ]);

        $this->actingAs($this->admin)
            ->post('/warehousing/locations', [
                'kind' => WarehouseLocation::KIND_BIN,
                'parent_id' => $zone->id,
                'code' => 'b-02',
            ])
            ->assertSessionHasErrors('code');
    }

    public function test_a_bin_holding_stock_cannot_be_marked_as_quarantine(): void
    {
        $zone = $this->zone();
        $bin = $this->bin($zone, 'B-01', 20);

        $this->putAway($bin, 5)->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->put('/warehousing/locations/'.$bin->id, [
                'kind' => WarehouseLocation::KIND_BIN,
                'parent_id' => $zone->id,
                'code' => 'B-01',
                'capacity' => 20,
                'is_active' => true,
                'is_quarantine' => true,
            ])
            ->assertSessionHasErrors('is_quarantine');

        $this->assertFalse($bin->fresh()->is_quarantine);
    }
}
