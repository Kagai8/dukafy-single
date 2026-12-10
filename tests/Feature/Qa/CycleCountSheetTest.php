<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\StockCountSession;
use App\Models\User;
use App\Models\WarehouseLocation;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Phase 12c — opening a cycle count snapshots the chosen scope blind,
 * prints the sheet as a PDF, and lets an open count be cancelled.
 */
class CycleCountSheetTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'advanced'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function zone(Branch $branch, string $code = 'A'): WarehouseLocation
    {
        return WarehouseLocation::create([
            'branch_id' => $branch->id,
            'kind' => WarehouseLocation::KIND_ZONE,
            'code' => $code,
        ]);
    }

    protected function rack(Branch $branch, WarehouseLocation $zone, string $code = 'R1'): WarehouseLocation
    {
        return WarehouseLocation::create([
            'branch_id' => $branch->id,
            'parent_id' => $zone->id,
            'kind' => WarehouseLocation::KIND_RACK,
            'code' => $code,
        ]);
    }

    protected function bin(Branch $branch, ?WarehouseLocation $parent, string $code = 'B-01'): WarehouseLocation
    {
        return WarehouseLocation::create([
            'branch_id' => $branch->id,
            'parent_id' => $parent?->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => $code,
        ]);
    }

    protected function open(Branch $branch, string $scope, ?int $locationId = null)
    {
        return $this->actingAs($this->admin)->post('/warehousing/counts', [
            'branch_id' => $branch->id,
            'scope' => $scope,
            'warehouse_location_id' => $locationId,
        ]);
    }

    public function test_product_scope_snapshots_every_stocked_line_blind(): void
    {
        $this->pack($this->warehouse);

        $this->open($this->warehouse, StockCountSession::SCOPE_PRODUCT)
            ->assertRedirect(route('warehousing.index', [
                'branch' => $this->warehouse->id,
                'tab' => 'counts',
            ]));

        $session = StockCountSession::withoutGlobalScopes()->firstOrFail();

        $this->assertSame('CNT-'.date('Y').'-00001', $session->reference);
        $this->assertSame(StockCountSession::STATUS_OPEN, $session->status);
        $this->assertNull($session->warehouse_location_id);

        $lines = $session->lines()->orderBy('product_id')->get();

        $this->assertCount(2, $lines);
        $this->assertSame([$this->productA->id, $this->productB->id], $lines->pluck('product_id')->all());
        $this->assertSame([100.0, 50.0], $lines->pluck('system_qty')->all());
        $this->assertTrue($lines->every(fn ($line) => $line->warehouse_location_id === null));
        $this->assertTrue($lines->every(fn ($line) => $line->counted_qty === null));
    }

    public function test_zone_scope_collects_floor_and_rack_bins_under_the_zone(): void
    {
        $this->pack($this->warehouse);
        $zone = $this->zone($this->warehouse);
        $rack = $this->rack($this->warehouse, $zone);
        $rackBin = $this->bin($this->warehouse, $rack, 'B-01');
        $floorBin = $this->bin($this->warehouse, $zone, 'F-01');

        $this->actingAs($this->admin)->post('/warehousing/putaway', [
            'branch_id' => $this->warehouse->id,
            'warehouse_location_id' => $rackBin->id,
            'product_id' => $this->productA->id,
            'quantity' => 40,
        ])->assertRedirect();

        $this->actingAs($this->admin)->post('/warehousing/putaway', [
            'branch_id' => $this->warehouse->id,
            'warehouse_location_id' => $floorBin->id,
            'product_id' => $this->productB->id,
            'quantity' => 15,
        ])->assertRedirect();

        $this->open($this->warehouse, StockCountSession::SCOPE_ZONE, $zone->id)
            ->assertRedirect();

        $session = StockCountSession::withoutGlobalScopes()->firstOrFail();
        $lines = $session->lines()->orderBy('warehouse_location_id')->get();

        $this->assertSame($zone->id, (int) $session->warehouse_location_id);
        $this->assertCount(2, $lines);
        $this->assertEqualsCanonicalizing(
            [$rackBin->id, $floorBin->id],
            $lines->pluck('warehouse_location_id')->map(fn ($id) => (int) $id)->all(),
        );
        $this->assertSame(40, (int) $lines->firstWhere('warehouse_location_id', $rackBin->id)->system_qty);
        $this->assertSame(15, (int) $lines->firstWhere('warehouse_location_id', $floorBin->id)->system_qty);
    }

    public function test_an_empty_scope_is_rejected(): void
    {
        $this->pack($this->warehouse);
        $emptyBin = $this->bin($this->warehouse, $this->zone($this->warehouse));

        $this->open($this->warehouse, StockCountSession::SCOPE_BIN, $emptyBin->id)
            ->assertSessionHasErrors('scope');

        $this->assertSame(0, StockCountSession::withoutGlobalScopes()->count());
    }

    public function test_bin_scope_rejects_a_zone_reference(): void
    {
        $this->pack($this->warehouse);
        $zone = $this->zone($this->warehouse);

        $this->open($this->warehouse, StockCountSession::SCOPE_BIN, $zone->id)
            ->assertSessionHasErrors('warehouse_location_id');
    }

    public function test_standard_pack_branches_cannot_count(): void
    {
        $this->pack($this->warehouse, 'standard');

        $this->open($this->warehouse, StockCountSession::SCOPE_PRODUCT)
            ->assertForbidden();
    }

    public function test_the_sheet_streams_as_a_pdf(): void
    {
        $this->pack($this->warehouse);
        $this->open($this->warehouse, StockCountSession::SCOPE_PRODUCT);

        $session = StockCountSession::withoutGlobalScopes()->firstOrFail();

        $response = $this->actingAs($this->admin)
            ->get('/warehousing/counts/'.$session->id.'/sheet');

        $response->assertOk();
        $response->assertHeader('content-type', 'application/pdf');
    }

    public function test_only_open_counts_can_be_cancelled(): void
    {
        $this->pack($this->warehouse);
        $this->open($this->warehouse, StockCountSession::SCOPE_PRODUCT);

        $session = StockCountSession::withoutGlobalScopes()->firstOrFail();

        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/cancel')
            ->assertRedirect();

        $this->assertSame(
            StockCountSession::STATUS_CANCELLED,
            $session->fresh()->status,
        );

        $this->actingAs($this->admin)
            ->post('/warehousing/counts/'.$session->id.'/cancel')
            ->assertStatus(422);
    }

    public function test_the_counts_tab_lists_sheets_and_needs_its_permission(): void
    {
        $this->pack($this->warehouse);
        $zone = $this->zone($this->warehouse);

        $this->open($this->warehouse, StockCountSession::SCOPE_PRODUCT);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=counts&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'counts')
                ->where('counts', fn ($rows) => count($rows) === 1
                    && $rows[0]['status'] === 'open'
                    && $rows[0]['lines'] === 2)
                ->where('countScopes.zones', fn ($zones) => count($zones) === 1
                    && $zones[0]['id'] === $zone->id)
                ->where('countSummary.open', 1)
                ->where('can.performCounts', true)
                ->where('tabs', fn ($tabs) => collect($tabs)
                    ->firstWhere('id', 'counts')['enabled'] === true)
            );

        $clerk = User::create([
            'name' => 'QA Board Clerk',
            'email' => 'qa.board.clerk@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $clerk->givePermissionTo('access-warehousing');

        $this->actingAs($clerk)
            ->get('/warehousing?tab=counts&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tab', 'overview')
                ->where('tabs', fn ($tabs) => collect($tabs)
                    ->firstWhere('id', 'counts')['enabled'] === false)
            );

        $this->actingAs($clerk)
            ->post('/warehousing/counts', [
                'branch_id' => $this->warehouse->id,
                'scope' => 'product',
            ])
            ->assertForbidden();
    }
}
