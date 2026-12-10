<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Phase 11.14 — a user works in Warehousing when their warehouse_console
 * flag is on, they can open the board, and a branch in their scope runs a
 * warehouse pack. Only then do the standalone transfer screens step aside.
 */
class PackConsolidationTest extends QaTestCase
{
    protected function pack(Branch $branch, string $pack = 'standard'): Branch
    {
        $branch->update([
            'warehouse_pack' => $pack,
            'warehouse_features' => Branch::warehousePackFeatures($pack),
        ]);

        return $branch->fresh();
    }

    protected function clerk(Branch $branch, bool $console, string ...$permissions): User
    {
        $user = User::create([
            'name' => 'QA Clerk '.$branch->code,
            'email' => 'qa.clerk.'.strtolower($branch->code).'.'.($console ? 'console' : 'legacy').'@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $branch->id,
            'warehouse_console' => $console,
        ]);

        $user->givePermissionTo($permissions);

        return $user->fresh();
    }

    public function test_a_console_user_on_a_packed_branch_is_consolidated(): void
    {
        $this->pack($this->warehouse);
        $clerk = $this->clerk(
            $this->warehouse,
            true,
            'access-stock-transfers',
            'access-stock-transfer-reports',
        );

        $this->actingAs($clerk)
            ->get('/stock-transfers')
            ->assertRedirect('/warehousing?tab=dispatch');

        $this->actingAs($clerk)
            ->get('/stock-transfer-items')
            ->assertRedirect('/warehousing?tab=dispatch&sub=history');

        $this->actingAs($clerk)
            ->get('/warehousing')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehousing.pack_only', true)
            );
    }

    public function test_the_flag_is_off_by_default_and_keeps_the_standalone_screens(): void
    {
        $this->pack($this->warehouse);
        $clerk = $this->clerk($this->warehouse, false, 'access-stock-transfers');

        $this->actingAs($clerk)
            ->get('/stock-transfers')
            ->assertOk();

        $this->actingAs($clerk)
            ->get('/warehousing')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehousing.pack_only', false)
            );
    }

    public function test_a_console_user_without_a_packed_branch_keeps_the_screens(): void
    {
        $clerk = $this->clerk($this->branch, true, 'access-stock-transfers');

        $this->actingAs($clerk)
            ->get('/stock-transfers')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehousing.pack_only', false)
            );
    }

    public function test_report_only_users_are_never_redirected_into_a_403(): void
    {
        $this->pack($this->warehouse);
        $reportClerk = $this->clerk($this->warehouse, true, 'access-stock-transfer-reports');

        $this->actingAs($reportClerk)
            ->get('/stock-transfer-items')
            ->assertOk();
    }

    public function test_super_administrators_default_to_the_warehousing_console(): void
    {
        $this->assertTrue($this->admin->fresh()->warehouse_console);
    }

    public function test_purchasing_and_returns_screens_move_into_the_board(): void
    {
        $this->pack($this->warehouse);
        $clerk = $this->clerk(
            $this->warehouse,
            true,
            'access-purchase-orders',
            'access-purchase-order-items',
            'access-supplier-returns',
        );

        $this->actingAs($clerk)
            ->get('/purchase-orders')
            ->assertRedirect('/warehousing?tab=inbound');

        $this->actingAs($clerk)
            ->get('/purchase-order-items')
            ->assertRedirect('/warehousing?tab=inbound');

        $this->actingAs($clerk)
            ->get('/supplier-returns')
            ->assertRedirect('/warehousing?tab=returns');
    }

    public function test_the_returns_tab_renders_the_supplier_return_register(): void
    {
        $this->pack($this->warehouse);
        $clerk = $this->clerk($this->warehouse, true, 'access-supplier-returns');

        $this->actingAs($clerk)
            ->get('/warehousing?tab=returns')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('warehousing/index')
                ->where('tab', 'returns')
                ->has('supplierReturns.returns.data')
                ->has('supplierReturns.stats')
                ->where('supplierReturns.can.process', false)
                ->where('supplierReturns.branches', fn ($branches) => count($branches) === 1
                    && $branches[0]['id'] === $this->warehouse->id
                )
            );
    }

    public function test_legacy_users_keep_the_standalone_purchasing_screens(): void
    {
        $this->pack($this->warehouse);
        $clerk = $this->clerk(
            $this->warehouse,
            false,
            'access-purchase-orders',
            'access-supplier-returns',
        );

        $this->actingAs($clerk)->get('/purchase-orders')->assertOk();
        $this->actingAs($clerk)->get('/supplier-returns')->assertOk();
    }
}
