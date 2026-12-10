<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\CompanySetting;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: warehouse machinery packs (Phase 8).
 */
class WarehousePackTest extends QaTestCase
{
    public function test_packs_unlock_the_expected_workflow_keys(): void
    {
        $none = Branch::warehousePackFeatures('none');
        $standard = Branch::warehousePackFeatures('standard');
        $advanced = Branch::warehousePackFeatures('advanced');

        $this->assertSame(Branch::WAREHOUSE_FEATURES, array_keys($advanced));
        $this->assertCount(count(Branch::STANDARD_FEATURES) + count(Branch::ADVANCED_FEATURES), $advanced);
        $this->assertFalse($none['expected_deliveries']);
        $this->assertFalse($none['bins']);

        foreach (Branch::STANDARD_FEATURES as $key) {
            $this->assertTrue($standard[$key], "standard should unlock {$key}");
            $this->assertTrue($advanced[$key], "advanced should include {$key}");
        }

        foreach (Branch::ADVANCED_FEATURES as $key) {
            $this->assertFalse($standard[$key], "standard should not unlock {$key}");
            $this->assertTrue($advanced[$key], "advanced should unlock {$key}");
        }
    }

    public function test_putaway_capacity_and_barcode_are_no_longer_separate_keys(): void
    {
        $advanced = Branch::warehousePackFeatures('advanced');

        $this->assertArrayNotHasKey('putaway', $advanced);
        $this->assertArrayNotHasKey('capacity', $advanced);
        $this->assertArrayNotHasKey('barcode_scanning', $advanced);
        $this->assertTrue($advanced['bins'], 'bins carries putaway and bin capacity.');
        $this->assertSame('Bins & putaway', Branch::warehouseFeatureLabels()['bins']);
    }

    public function test_a_custom_pack_stores_only_the_chosen_workflows(): void
    {
        $this->actingAs($this->admin)
            ->post('/branches', [
                'name' => 'QA Custom Hub',
                'type' => 'warehouse',
                'address' => 'Industrial Area',
                'warehouse_pack' => 'custom',
                'warehouse_features' => [
                    'bins' => true,
                    'team_tasks' => true,
                    'scheduled_dispatch' => true,
                ],
            ])
            ->assertRedirect(route('branches.index'));

        $branch = Branch::where('name', 'QA Custom Hub')->firstOrFail();

        $this->assertSame('custom', $branch->warehouse_pack);
        $this->assertTrue($branch->hasWarehouseFeature('bins'));
        $this->assertTrue($branch->hasWarehouseFeature('team_tasks'));
        $this->assertTrue($branch->hasWarehouseFeature('scheduled_dispatch'));
        $this->assertFalse($branch->hasWarehouseFeature('dock_slots'));
        $this->assertFalse($branch->hasWarehouseFeature('aging_report'));
        $this->assertSame(Branch::WAREHOUSE_FEATURES, array_keys($branch->warehouse_features));
    }

    public function test_an_empty_custom_selection_collapses_to_none(): void
    {
        $this->actingAs($this->admin)
            ->post('/branches', [
                'name' => 'QA Empty Custom Hub',
                'type' => 'warehouse',
                'address' => 'Industrial Area',
                'warehouse_pack' => 'custom',
                'warehouse_features' => [],
            ])
            ->assertRedirect(route('branches.index'));

        $branch = Branch::where('name', 'QA Empty Custom Hub')->firstOrFail();
        $this->assertSame('none', $branch->warehouse_pack);
    }

    public function test_switching_to_custom_keeps_unsubmitted_keys(): void
    {
        $hub = Branch::create([
            'name' => 'QA Advanced Hub',
            'code' => 'BR-9210',
            'type' => 'warehouse',
            'address' => 'Industrial Area',
            'receives_supplier_deliveries' => true,
            'sells_to_customers' => false,
            'holds_stock' => true,
            'warehouse_pack' => 'advanced',
            'warehouse_features' => Branch::warehousePackFeatures('advanced'),
        ]);

        $this->actingAs($this->admin)
            ->put("/branches/{$hub->id}", [
                'name' => $hub->name,
                'type' => 'warehouse',
                'address' => 'Industrial Area',
                'warehouse_pack' => 'custom',
                'warehouse_features' => ['dock_slots' => false],
            ])
            ->assertRedirect();

        $hub->refresh();
        $this->assertSame('custom', $hub->warehouse_pack);
        $this->assertFalse($hub->hasWarehouseFeature('dock_slots'));
        $this->assertTrue($hub->hasWarehouseFeature('bins'));
        $this->assertTrue($hub->hasWarehouseFeature('team_tasks'));
    }

    public function test_a_branch_stores_the_pack_and_its_feature_map(): void
    {
        $this->actingAs($this->admin)
            ->post('/branches', [
                'name' => 'QA Distribution Hub',
                'type' => 'warehouse',
                'address' => 'Industrial Area',
                'warehouse_pack' => 'standard',
            ])
            ->assertRedirect(route('branches.index'));

        $branch = Branch::where('name', 'QA Distribution Hub')->firstOrFail();
        $this->assertSame('standard', $branch->warehouse_pack);
        $this->assertTrue($branch->hasWarehouseFeature('expected_deliveries'));
        $this->assertFalse($branch->hasWarehouseFeature('bins'));

        $this->actingAs($this->admin)
            ->put("/branches/{$branch->id}", [
                'name' => $branch->name,
                'type' => 'warehouse',
                'address' => 'Industrial Area',
                'warehouse_pack' => 'advanced',
            ])
            ->assertRedirect();

        $branch->refresh();
        $this->assertSame('advanced', $branch->warehouse_pack);
        $this->assertTrue($branch->hasWarehouseFeature('bins'));
        $this->assertTrue($branch->hasWarehouseFeature('cycle_counts'));
    }

    public function test_pack_collapses_to_none_when_the_branch_cannot_store_stock(): void
    {
        $this->actingAs($this->admin)
            ->post('/branches', [
                'name' => 'QA Online Storefront',
                'type' => 'online',
                'address' => 'Remote',
                'warehouse_pack' => 'advanced',
            ])
            ->assertRedirect(route('branches.index'));

        $branch = Branch::where('name', 'QA Online Storefront')->firstOrFail();
        $this->assertSame('none', $branch->warehouse_pack);
        $this->assertFalse($branch->hasWarehouseFeature('bins'));
    }

    public function test_turning_off_stock_clears_the_pack_on_update(): void
    {
        $branch = Branch::create([
            'name' => 'QA Hub',
            'code' => 'BR-9201',
            'type' => 'warehouse',
            'address' => 'Industrial Area',
            'receives_supplier_deliveries' => true,
            'sells_to_customers' => false,
            'holds_stock' => true,
        ]);
        $branch->update([
            'warehouse_pack' => 'standard',
            'warehouse_features' => Branch::warehousePackFeatures('standard'),
        ]);

        $this->actingAs($this->admin)
            ->put("/branches/{$branch->id}", [
                'name' => $branch->name,
                'type' => 'warehouse',
                'address' => 'Industrial Area',
                'holds_stock' => false,
                'warehouse_pack' => 'advanced',
            ])
            ->assertRedirect();

        $branch->refresh();
        $this->assertSame('none', $branch->warehouse_pack);
        $this->assertFalse($branch->hasWarehouseFeature('bins'));
    }

    public function test_the_import_accepts_only_the_preset_packs(): void
    {
        $header = ['name', 'type', 'phone', 'email', 'town', 'address', 'can_receive', 'can_sell', 'can_hold', 'warehouse_pack'];
        $row = ['QA Imported Custom', 'warehouse', '', '', '', 'Industrial Area', '', '', '', 'custom'];
        $csv = implode(',', $header)."\n".implode(',', $row)."\n";

        $this->actingAs($this->admin)
            ->post('/branches/import', [
                'file' => \Illuminate\Http\UploadedFile::fake()->createWithContent('branches.csv', $csv),
            ])
            ->assertSessionHas('error');

        $this->assertFalse(Branch::where('name', 'QA Imported Custom')->exists());
    }

    public function test_the_directory_counts_unpacked_stock_holding_branches(): void
    {
        $this->actingAs($this->admin)
            ->get('/branches')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stats.unpacked', 2) // the seeded warehouse and the retail branch
            );

        Branch::create([
            'name' => 'QA Shop Without Pack',
            'code' => 'BR-9211',
            'type' => 'retail',
            'address' => 'Nakuru CBD',
            'receives_supplier_deliveries' => true,
            'sells_to_customers' => true,
            'holds_stock' => true,
        ]);

        $this->actingAs($this->admin)
            ->get('/branches')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stats.unpacked', 3)
            );
    }

    public function test_set_all_standard_upgrades_only_eligible_branches(): void
    {
        $shop = Branch::create([
            'name' => 'QA Packless Shop',
            'code' => 'BR-9212',
            'type' => 'retail',
            'address' => 'Nakuru CBD',
            'receives_supplier_deliveries' => true,
            'sells_to_customers' => true,
            'holds_stock' => true,
        ]);

        $office = Branch::create([
            'name' => 'QA Packless Office',
            'code' => 'BR-9213',
            'type' => 'office',
            'address' => 'Nairobi CBD',
            'receives_supplier_deliveries' => false,
            'sells_to_customers' => false,
            'holds_stock' => false,
        ]);

        $this->actingAs($this->admin)
            ->post('/branches/set-all-standard')
            ->assertSessionHas('success');

        $this->assertSame('standard', $shop->fresh()->warehouse_pack);
        $this->assertTrue($shop->fresh()->hasWarehouseFeature('expected_deliveries'));
        $this->assertSame('standard', $this->warehouse->fresh()->warehouse_pack);
        $this->assertSame('none', $office->fresh()->warehouse_pack);
    }

    public function test_set_all_standard_refuses_while_warehousing_is_off(): void
    {
        CompanySetting::setModule(CompanySetting::MODULE_WAREHOUSING, false);

        $this->actingAs($this->admin)
            ->post('/branches/set-all-standard')
            ->assertSessionHas('error');

        $this->assertSame('none', $this->warehouse->fresh()->warehouse_pack);
    }

    public function test_the_directory_filters_by_machinery_pack(): void
    {
        Branch::create([
            'name' => 'QA Standard Hub',
            'code' => 'BR-9202',
            'type' => 'warehouse',
            'address' => 'Industrial Area',
            'receives_supplier_deliveries' => true,
            'sells_to_customers' => false,
            'holds_stock' => true,
            'warehouse_pack' => 'standard',
            'warehouse_features' => Branch::warehousePackFeatures('standard'),
        ]);

        $this->actingAs($this->admin)
            ->get('/branches?pack=standard')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('branches/index')
                ->where('filters.pack', 'standard')
                ->where('filteredCount', 1)
            );

        $this->actingAs($this->admin)
            ->get('/branches?pack=advanced')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('branches/index')
                ->where('filteredCount', 0)
            );
    }
}
