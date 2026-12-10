<?php

namespace Tests\Feature\Qa;

use App\Models\StockAdjustment;
use App\Models\StockCountSession;
use App\Support\StockLedger;
use Inertia\Testing\AssertableInertia as Assert;
use Spatie\Permission\Models\Permission;

/**
 * Phase 12b foundations: count sheet schema, the ledger movement that posting
 * will use, the count permissions and the manual-adjustments screen split.
 */
class CycleCountFoundationTest extends QaTestCase
{
    public function test_cycle_count_movement_posts_in_both_directions_under_its_own_label(): void
    {
        $this->actingAs($this->admin);
        $this->stockAt($this->productA, $this->warehouse, 40);

        StockLedger::post($this->productA->id, $this->warehouse->id, -4, StockLedger::CYCLE_COUNT);

        $this->assertSame(36, $this->qty($this->productA, $this->warehouse));
        $this->assertSame('Cycle count', StockLedger::label(StockLedger::CYCLE_COUNT));

        StockLedger::post($this->productA->id, $this->warehouse->id, 6, StockLedger::CYCLE_COUNT);

        $this->assertSame(42, $this->qty($this->productA, $this->warehouse));
        $this->assertSame(
            2,
            StockAdjustment::where('movement_type', StockLedger::CYCLE_COUNT)->count(),
        );
    }

    public function test_manual_adjustments_screen_hides_cycle_count_rows(): void
    {
        $this->actingAs($this->admin);

        $manual = StockAdjustment::create([
            'product_id' => $this->productA->id,
            'branch_id' => $this->warehouse->id,
            'user_id' => $this->admin->id,
            'type' => 'out',
            'movement_type' => StockLedger::ADJUSTMENT,
            'quantity' => 2,
            'old_stock' => 100,
            'new_stock' => 98,
        ]);

        StockAdjustment::create([
            'product_id' => $this->productB->id,
            'branch_id' => $this->warehouse->id,
            'user_id' => $this->admin->id,
            'type' => 'out',
            'movement_type' => StockLedger::CYCLE_COUNT,
            'quantity' => 1,
            'old_stock' => 50,
            'new_stock' => 49,
        ]);

        $this->get(route('stock-adjustments.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('stockadjustments/index')
                ->has('adjustments.data', 1)
                ->where('adjustments.data.0.id', $manual->id));
    }

    public function test_count_session_gets_reference_and_lines(): void
    {
        $this->actingAs($this->admin);

        $session = StockCountSession::create([
            'branch_id' => $this->warehouse->id,
            'scope' => StockCountSession::SCOPE_PRODUCT,
            'status' => StockCountSession::STATUS_OPEN,
            'created_by_id' => $this->admin->id,
        ]);

        $line = $session->lines()->create([
            'product_id' => $this->productA->id,
            'system_qty' => 100,
        ]);

        $this->assertSame('CNT-'.date('Y').'-00001', $session->reference);
        $this->assertNull($line->counted_qty);
        $this->assertTrue($session->lines()->whereKey($line->id)->exists());
    }

    public function test_cycle_count_permissions_are_seeded_for_the_super_administrator(): void
    {
        foreach (['access-cycle-counts', 'perform-cycle-counts', 'post-cycle-counts'] as $name) {
            $this->assertTrue(
                Permission::where('name', $name)->where('module', 'warehousing')->exists(),
                "Permission [{$name}] should be seeded under warehousing.",
            );

            $this->assertTrue(
                $this->admin->hasPermissionTo($name),
                "Super administrator should hold [{$name}].",
            );
        }
    }

    public function test_cycle_count_adjustment_reason_is_seeded(): void
    {
        $this->assertDatabaseHas('adjustment_reasons', [
            'name' => 'Cycle count',
            'slug' => 'cycle-count',
        ]);
    }
}
