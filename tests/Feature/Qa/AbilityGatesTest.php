<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: branch abilities gate the selling, receiving and stock-holding screens (Phase 7).
 */
class AbilityGatesTest extends QaTestCase
{
    protected function clerk(Branch $branch, array $permissions): User
    {
        $user = User::create([
            'name' => 'QA Clerk',
            'email' => 'qa.clerk@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $branch->id,
        ]);

        foreach ($permissions as $permission) {
            $user->givePermissionTo($permission);
        }

        return $user->fresh();
    }

    protected function silentBranch(string $name, string $code, string $type): Branch
    {
        return Branch::create([
            'name' => $name,
            'code' => $code,
            'type' => $type,
            'address' => 'QA',
            'receives_supplier_deliveries' => false,
            'sells_to_customers' => false,
            'holds_stock' => false,
        ]);
    }

    public function test_pos_is_blocked_for_a_branch_that_cannot_sell(): void
    {
        $office = $this->silentBranch('QA Office', 'BR-9101', 'office');
        $clerk = $this->clerk($office, ['access-pos']);

        $this->actingAs($clerk)->get('/pos')->assertForbidden();

        $this->actingAs($clerk)
            ->post('/pos', [])
            ->assertSessionHas('error');

        $this->assertSame(0, PosSale::count());
    }

    public function test_quotation_store_is_blocked_for_a_branch_that_cannot_sell(): void
    {
        $office = $this->silentBranch('QA Office', 'BR-9101', 'office');
        $clerk = $this->clerk($office, ['access-quotations']);

        $this->actingAs($clerk)
            ->post('/quotations', [])
            ->assertSessionHas('error');
    }

    public function test_invoice_store_and_post_are_blocked_for_a_branch_that_cannot_sell(): void
    {
        $office = $this->silentBranch('QA Office', 'BR-9101', 'office');
        $clerk = $this->clerk($office, ['access-invoices']);

        $this->actingAs($clerk)
            ->post('/invoices', [])
            ->assertSessionHas('error');

        $invoice = Invoice::create([
            'branch_id' => $office->id,
            'user_id' => $this->admin->id,
            'customer_id' => $this->customer->id,
            'invoice_number' => 'INV-QA-000001',
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->toDateString(),
            'sub_total' => 100,
            'tax_amount' => 0,
            'discount_amount' => 0,
            'total_amount' => 100,
            'paid_amount' => 0,
            'status' => 'draft',
            'payment_status' => 'unpaid',
            'payment_arrangement' => 'full',
        ]);

        $this->actingAs($clerk)
            ->post("/invoices/{$invoice->id}/post")
            ->assertSessionHas('error');

        $this->assertSame('draft', $invoice->fresh()->status);
    }

    public function test_purchase_orders_only_offer_and_accept_receiving_branches(): void
    {
        $office = $this->silentBranch('QA Office', 'BR-9101', 'office');

        $this->actingAs($this->admin)
            ->get('/purchase-orders/create')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('purchase-orders/create')
                ->where('lookupData.branches', fn ($branches) => collect($branches)
                    ->pluck('id')
                    ->contains($this->warehouse->id)
                    && ! collect($branches)->pluck('id')->contains($office->id)
                )
            );

        $this->actingAs($this->admin)
            ->post('/purchase-orders', [
                'supplier_id' => $this->supplier->id,
                'branch_id' => $office->id,
                'order_date' => now()->toDateString(),
                'items' => [
                    ['product_id' => $this->productA->id, 'quantity' => 1, 'cost' => 10],
                ],
            ])
            ->assertSessionHasErrors('branch_id');
    }

    public function test_stock_transfers_only_accept_branches_that_hold_stock(): void
    {
        $office = $this->silentBranch('QA Office', 'BR-9101', 'office');

        $this->actingAs($this->admin)
            ->post('/stock-transfers', [
                'source_branch_id' => $this->warehouse->id,
                'destination_branch_id' => $office->id,
                'transfer_date' => now()->toDateString(),
                'items' => [
                    ['product_id' => $this->productA->id, 'quantity' => 1],
                ],
            ])
            ->assertSessionHasErrors('destination_branch_id');

        $this->actingAs($this->admin)
            ->get('/stock-transfers')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('stocktransfers/index')
                ->where('lookupData.branches', fn ($branches) => ! collect($branches)
                    ->pluck('id')
                    ->contains($office->id)
                )
            );
    }

    public function test_adjustment_requests_only_accept_branches_that_hold_stock(): void
    {
        $office = $this->silentBranch('QA Office', 'BR-9101', 'office');

        $this->actingAs($this->admin)
            ->post('/stock-adjustment-requests', [
                'branch_id' => $office->id,
                'product_id' => $this->productA->id,
                'adjustment_reason_id' => $this->reasonId('Damage'),
                'quantity' => 1,
            ])
            ->assertSessionHasErrors('branch_id');
    }
}
