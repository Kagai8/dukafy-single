<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\CustomerDebt;
use App\Models\Invoice;
use App\Models\PaymentToCustomer;
use App\Models\Role;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;
use Spatie\Permission\PermissionRegistrar;

/**
 * QA: branch users must never read another branch's finance or transfer data.
 */
class BranchIsolationTest extends QaTestCase
{
    private function branchViewer(): User
    {
        $role = Role::create([
            'label' => 'QA Branch Viewer',
            'name' => 'qa-branch-viewer',
            'guard_name' => 'web',
            'is_active' => true,
            'all_branch_access' => false,
        ]);
        $role->syncPermissions([
            'access-debts',
            'access-financial-reports',
            'access-stock-transfer-reports',
            'access-valuation-reports',
        ]);

        $user = User::factory()->create([
            'name' => 'Branch Viewer',
            'email' => 'branch.viewer@example.test',
            'branch_id' => $this->branch->id,
            'is_active' => true,
        ]);
        $user->assignRole($role);
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        return $user->fresh();
    }

    private function debtFor(Branch $branch, float $amount): CustomerDebt
    {
        return CustomerDebt::create([
            'customer_id' => $this->customer->id,
            'branch_id' => $branch->id,
            'source_type' => Invoice::class,
            'source_id' => 0,
            'principal_amount' => $amount,
            'balance' => $amount,
            'status' => 'active',
        ]);
    }

    private function changeFor(Branch $branch, float $amount): PaymentToCustomer
    {
        return PaymentToCustomer::create([
            'branch_id' => $branch->id,
            'user_id' => $this->admin->id,
            'customer_id' => $this->customer->id,
            'amount' => $amount,
            'type' => 'change',
            'method' => 'cash',
            'payment_date' => now(),
        ]);
    }

    public function test_payment_to_customer_is_branch_scoped(): void
    {
        $this->changeFor($this->warehouse, 15);
        $this->changeFor($this->branch, 25);

        $viewer = $this->branchViewer();

        $this->actingAs($viewer);
        $visible = PaymentToCustomer::query()->pluck('amount')->map(fn ($v) => (float) $v)->all();
        $this->assertSame([25.0], $visible);

        $this->actingAs($this->admin);
        $this->assertCount(2, PaymentToCustomer::query()->pluck('amount'));
    }

    public function test_debtors_page_hides_other_branch_balances(): void
    {
        $this->debtFor($this->warehouse, 40);
        $this->debtFor($this->branch, 60);

        $this->actingAs($this->branchViewer())
            ->get(route('debts.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('debts/index')
                ->where('stats.total_outstanding', fn ($v) => (float) $v === 60.0)
                ->where('debtors.data.0.total_debt', fn ($v) => (float) $v === 60.0));
    }

    public function test_debt_aging_report_is_pinned_to_the_branch(): void
    {
        $this->debtFor($this->warehouse, 40);
        $this->debtFor($this->branch, 60);

        $this->actingAs($this->branchViewer())
            ->get(route('financial-reports.index', ['tab' => 'debt_aging']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('financial-reports/index')
                ->has('reportData.data', 1)
                ->where('reportData.data.0.balance', fn ($v) => (float) $v === 60.0));
    }

    public function test_transfer_items_report_only_shows_own_branch_transfers(): void
    {
        $elsewhere = Branch::create([
            'name' => 'Kisumu Branch',
            'code' => 'BR-0003',
            'type' => 'retail',
            'address' => 'Kisumu CBD',
        ]);

        $invisible = $this->createTransfer($this->warehouse->id, $elsewhere->id);
        $visible = $this->createTransfer($this->warehouse->id, $this->branch->id);

        $this->actingAs($this->branchViewer())
            ->get(route('stock-transfer-items.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('stock-transfer-items/index')
                ->has('items.data', 1)
                ->where('items.data.0.transfer_reference', $visible->reference));
    }

    public function test_valuation_movement_report_only_shows_own_branch_transfers(): void
    {
        $elsewhere = Branch::create([
            'name' => 'Kisumu Branch',
            'code' => 'BR-0003',
            'type' => 'retail',
            'address' => 'Kisumu CBD',
        ]);

        $this->createTransfer($this->warehouse->id, $elsewhere->id);
        $visible = $this->createTransfer($this->warehouse->id, $this->branch->id);

        $this->actingAs($this->branchViewer())
            ->get(route('valuation-reports.index', ['tab' => 'movement']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('valuation-reports/index')
                ->has('reportData.data', 1)
                ->where('reportData.data.0.reference_number', $visible->reference));
    }

    private function createTransfer(int $sourceId, int $destinationId): \App\Models\StockTransfer
    {
        $this->actingAs($this->admin)->post(route('stock-transfers.store'), [
            'source_branch_id' => $sourceId,
            'destination_branch_id' => $destinationId,
            'transfer_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 1],
            ],
        ])->assertRedirect();

        return \App\Models\StockTransfer::withoutGlobalScopes()->latest('id')->firstOrFail();
    }
}
