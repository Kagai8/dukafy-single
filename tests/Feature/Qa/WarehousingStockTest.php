<?php

namespace Tests\Feature\Qa;

use App\Models\StockAdjustment;
use App\Models\WarehouseLocation;
use App\Support\StockLedger;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the Stock and History board tabs (Phase 11.9).
 */
class WarehousingStockTest extends QaTestCase
{
    public function test_stock_tab_lists_lines_with_binned_placement_and_summary(): void
    {
        $zone = WarehouseLocation::create([
            'kind' => WarehouseLocation::KIND_ZONE,
            'code' => 'A',
            'name' => 'A',
        ]);

        $bin = WarehouseLocation::create([
            'parent_id' => $zone->id,
            'kind' => WarehouseLocation::KIND_BIN,
            'code' => 'B-01',
            'name' => 'B-01',
        ]);

        $this->actingAs($this->admin)
            ->post('/warehousing/putaway', [
                'warehouse_location_id' => $bin->id,
                'product_id' => $this->productA->id,
                'quantity' => 40,
            ])
            ->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=stock')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('tab', 'stock')
                ->where('stocks.total', 2)
                ->where('stocks.data.0.product', 'QA Widget A')
                ->where('stocks.data.0.on_hand', 100)
                ->where('stocks.data.0.binned', 40)
                ->where('stocks.data.0.unassigned', 60)
                ->where('stocks.data.0.low', false)
                ->where('stocks.data.1.product', 'QA Widget B')
                ->where('stocks.data.1.binned', 0)
                ->where('stockSummary.lines', 2)
                ->where('stockSummary.units', 150)
                ->where('stockSummary.binned', 40)
                ->where('stockSummary.unassigned', 110)
                ->where('stockSummary.value', fn ($value) => (float) $value === 22500.0)
            );
    }

    public function test_stock_tab_filters_by_search_and_out_of_stock(): void
    {
        $this->actingAs($this->admin)
            ->get('/warehousing?tab=stock&search=Widget+B')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stocks.total', 1)
                ->where('stocks.data.0.product', 'QA Widget B')
            );

        $this->stockAt($this->productB, 0);

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=stock&stock_filter=out')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stocks.total', 1)
                ->where('stocks.data.0.product', 'QA Widget B')
                ->where('stocks.data.0.out', true)
            );
    }

    public function test_history_tab_lists_ledger_movements_and_filters_them(): void
    {
        StockLedger::post(
            $this->productA->id,
            5,
            StockLedger::ADJUSTMENT,
            adjustmentReasonId: $this->reasonId('QA History Reason'),
            notes: 'QA ledger note',
            userId: $this->admin->id,
        );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=history')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('tab', 'history')
                ->where('stockHistory.total', 1)
                ->where('stockHistory.data.0.product', 'QA Widget A')
                ->where('stockHistory.data.0.movement', 'adjustment')
                ->where('stockHistory.data.0.movement_label', 'Adjustment')
                ->where('stockHistory.data.0.change', 5)
                ->where('stockHistory.data.0.old_stock', 100)
                ->where('stockHistory.data.0.new_stock', 105)
                ->where('stockHistory.data.0.reason', 'QA History Reason')
                ->where('stockHistory.data.0.notes', 'QA ledger note')
                ->where('stockHistory.data.0.by', $this->admin->name)
                ->where('stockMovements', fn ($options) => collect($options)
                    ->contains('id', 'adjustment'))
            );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=history&movement=adjustment')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stockHistory.total', 1)
            );

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=history&movement=sale')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stockHistory.total', 0)
            );
    }

    public function test_history_tab_filters_by_date_range(): void
    {
        StockLedger::post(
            $this->productA->id,
            5,
            StockLedger::ADJUSTMENT,
            adjustmentReasonId: $this->reasonId('QA Range Reason'),
            userId: $this->admin->id,
        );

        StockLedger::post(
            $this->productA->id,
            2,
            StockLedger::ADJUSTMENT,
            adjustmentReasonId: $this->reasonId('QA Range Reason'),
            userId: $this->admin->id,
        );

        $rows = StockAdjustment::withoutGlobalScopes()
            ->orderBy('id')
            ->get();

        $old = now()->subDays(10);
        DB::table('stock_adjustments')
            ->where('id', $rows[1]->id)
            ->update(['created_at' => $old, 'updated_at' => $old]);

        $base = '/warehousing?tab=history';
        $today = now()->toDateString();

        // Only the entry from today falls on/after today.
        $this->actingAs($this->admin)
            ->get($base.'&date_from='.$today)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('stockHistory.total', 1));

        // Only the backdated entry falls on/before yesterday.
        $this->actingAs($this->admin)
            ->get($base.'&date_to='.$old->toDateString())
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('stockHistory.total', 1));

        $this->actingAs($this->admin)
            ->get($base.'&date_from='.$old->copy()->subDay()->toDateString().'&date_to='.$old->copy()->addDay()->toDateString())
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stockHistory.total', 1)
                ->where('stockHistory.data.0.new_stock', 107)
            );

        $this->actingAs($this->admin)
            ->get($base.'&date_from=not-a-date')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('stockHistory.total', 2));
    }
}
