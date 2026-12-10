<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: branch profiles and ability filters (Phase 5).
 */
class BranchAbilitiesTest extends QaTestCase
{
    public function test_profiles_seed_the_expected_abilities(): void
    {
        $this->assertSame(
            ['receives_supplier_deliveries' => true, 'sells_to_customers' => false, 'holds_stock' => true],
            Branch::capabilityDefaults('warehouse')
        );
        $this->assertSame(
            ['receives_supplier_deliveries' => true, 'sells_to_customers' => true, 'holds_stock' => true],
            Branch::capabilityDefaults('retail')
        );
        $this->assertSame(
            ['receives_supplier_deliveries' => false, 'sells_to_customers' => false, 'holds_stock' => false],
            Branch::capabilityDefaults('office')
        );
        $this->assertSame(
            ['receives_supplier_deliveries' => false, 'sells_to_customers' => true, 'holds_stock' => false],
            Branch::capabilityDefaults('online')
        );
    }

    public function test_ability_filters_narrow_the_directory(): void
    {
        Branch::create([
            'name' => 'QA Office',
            'code' => 'BR-9001',
            'type' => 'office',
            'address' => 'HQ',
            'receives_supplier_deliveries' => false,
            'sells_to_customers' => false,
        ]);
        Branch::create([
            'name' => 'QA Direct Shop',
            'code' => 'BR-9002',
            'type' => 'retail',
            'address' => 'Street',
            'receives_supplier_deliveries' => true,
            'sells_to_customers' => true,
        ]);

        // Seed already provides: warehouse (receive only) + retail branch (sells and receives).
        $cases = [
            'sell' => 2,
            'receive' => 3,
            'both' => 2,
            'none' => 1,
        ];

        foreach ($cases as $abilities => $expected) {
            $this->actingAs($this->admin)
                ->get('/branches?abilities='.$abilities)
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page
                    ->component('branches/index')
                    ->where('filteredCount', $expected)
                    ->where('filters.abilities', $abilities)
                );
        }
    }

    public function test_stats_count_abilities_not_types(): void
    {
        Branch::create([
            'name' => 'QA Office',
            'code' => 'BR-9001',
            'type' => 'office',
            'address' => 'HQ',
            'receives_supplier_deliveries' => false,
            'sells_to_customers' => false,
        ]);

        $this->actingAs($this->admin)
            ->get('/branches')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('branches/index')
                ->where('stats.total', 3)
                ->where('stats.sells', 1)
                ->where('stats.receives', 2)
                ->has('stats.inactive')
            );
    }

    public function test_office_profile_is_accepted_on_create(): void
    {
        $this->actingAs($this->admin)
            ->post('/branches', [
                'name' => 'QA HQ',
                'type' => 'office',
                'address' => 'Head Office',
            ])
            ->assertRedirect(route('branches.index'));

        $branch = Branch::withoutGlobalScopes()->where('name', 'QA HQ')->firstOrFail();
        $this->assertSame('office', $branch->type);
        $this->assertFalse($branch->receives_supplier_deliveries);
        $this->assertFalse($branch->sells_to_customers);
        $this->assertFalse($branch->holds_stock);
    }

    public function test_holds_stock_filter_narrows_the_directory(): void
    {
        Branch::create([
            'name' => 'QA Online Fulfilment',
            'code' => 'BR-9003',
            'type' => 'online',
            'address' => 'Remote',
            'receives_supplier_deliveries' => false,
            'sells_to_customers' => true,
            'holds_stock' => false,
        ]);

        // Seeder: warehouse + retail branch both hold stock.
        $this->actingAs($this->admin)
            ->get('/branches?holds=yes')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('branches/index')
                ->where('filters.holds', 'yes')
                ->where('filteredCount', 2)
            );

        $this->actingAs($this->admin)
            ->get('/branches?holds=no')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('branches/index')
                ->where('filters.holds', 'no')
                ->where('filteredCount', 1)
            );
    }
}
