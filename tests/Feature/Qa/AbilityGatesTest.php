<?php

namespace Tests\Feature\Qa;

use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: module permissions gate the selling, purchasing and adjustment screens.
 */
class AbilityGatesTest extends QaTestCase
{
    protected function clerk(array $permissions = []): User
    {
        $user = User::create([
            'name' => 'QA Clerk',
            'email' => 'qa.clerk@example.test',
            'password' => Hash::make('password'),
        ]);

        foreach ($permissions as $permission) {
            $user->givePermissionTo($permission);
        }

        return $user->fresh();
    }

    public function test_pos_requires_the_pos_permission(): void
    {
        $clerk = $this->clerk();

        $this->actingAs($clerk)->get('/pos')->assertForbidden();

        $this->actingAs($clerk)
            ->post('/pos', [])
            ->assertForbidden();

        $this->assertSame(0, PosSale::count());
    }

    public function test_quotation_store_requires_the_quotations_permission(): void
    {
        $clerk = $this->clerk();

        $this->actingAs($clerk)
            ->post('/quotations', [])
            ->assertForbidden();
    }

    public function test_invoice_store_and_post_require_the_invoices_permission(): void
    {
        $clerk = $this->clerk();

        $this->actingAs($clerk)
            ->post('/invoices', [])
            ->assertForbidden();

        $invoice = Invoice::create([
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
            ->assertForbidden();

        $this->assertSame('draft', $invoice->fresh()->status);
    }

    public function test_purchase_order_screen_offers_suppliers_and_buyable_products(): void
    {
        $this->actingAs($this->admin)
            ->get('/purchase-orders/create')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('purchase-orders/create')
                ->where('lookupData.suppliers', fn ($suppliers) => collect($suppliers)
                    ->pluck('id')
                    ->contains($this->supplier->id))
                ->where('lookupData.products', fn ($products) => collect($products)
                    ->pluck('id')
                    ->contains($this->productA->id))
            );
    }

    public function test_adjustment_requests_validate_the_reason_and_product(): void
    {
        $this->actingAs($this->admin)
            ->post('/stock-adjustment-requests', [
                'product_id' => $this->productA->id,
                'quantity' => 1,
            ])
            ->assertSessionHasErrors('adjustment_reason_id');

        $this->actingAs($this->admin)
            ->post('/stock-adjustment-requests', [
                'product_id' => 999999,
                'adjustment_reason_id' => $this->reasonId('Damage'),
                'quantity' => 1,
            ])
            ->assertSessionHasErrors('product_id');
    }
}
