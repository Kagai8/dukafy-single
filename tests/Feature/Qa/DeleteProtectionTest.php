<?php

namespace Tests\Feature\Qa;

use App\Models\Brand;
use App\Models\Customer;
use App\Models\CustomerReturn;
use App\Models\Supplier;

/**
 * QA: directory records that other modules already use cannot be deleted —
 * the delete comes back with a `delete_error` explanation instead of a 500
 * or a silent cascade.
 */
class DeleteProtectionTest extends QaTestCase
{
    public function test_directory_records_used_by_products_are_blocked(): void
    {
        $this->actingAs($this->admin)
            ->delete(route('brands.destroy', $this->brand->id))
            ->assertSessionHasErrors('delete_error');

        $this->actingAs($this->admin)
            ->delete(route('categories.destroy', $this->category->id))
            ->assertSessionHasErrors('delete_error');

        $this->assertDatabaseHas('brands', ['id' => $this->brand->id]);
        $this->assertDatabaseHas('categories', ['id' => $this->category->id]);
    }

    public function test_unused_directory_records_still_delete(): void
    {
        $brand = Brand::create(['name' => 'Spare Brand', 'slug' => 'spare-brand']);

        $this->actingAs($this->admin)
            ->delete(route('brands.destroy', $brand->id))
            ->assertSessionHasNoErrors();

        $this->assertDatabaseMissing('brands', ['id' => $brand->id]);
    }

    public function test_product_with_history_cannot_be_deleted(): void
    {
        $this->actingAs($this->admin)
            ->delete(route('products.destroy', $this->productA->id))
            ->assertSessionHasErrors('delete_error');

        $this->assertDatabaseHas('products', ['id' => $this->productA->id]);
    }

    public function test_product_without_history_deletes(): void
    {
        $product = $this->makeProduct('QA Fresh Product', 50, 40, 30);

        $this->actingAs($this->admin)
            ->delete(route('products.destroy', $product->id))
            ->assertSessionHasNoErrors();

        $this->assertDatabaseMissing('products', ['id' => $product->id]);
    }

    public function test_supplier_with_returns_is_blocked(): void
    {
        $supplier = Supplier::create([
            'name' => 'QA Return Supplier',
            'slug' => 'qa-return-supplier',
            'is_active' => true,
        ]);

        $this->actingAs($this->admin)->post(route('supplier-returns.store'), [
            'branch_id' => $this->warehouse->id,
            'supplier_id' => $supplier->id,
            'items' => [
                [
                    'product_id' => $this->productA->id,
                    'quantity' => 1,
                    'unit_cost' => 60,
                ],
            ],
        ])->assertSessionHasNoErrors();

        $this->actingAs($this->admin)
            ->delete(route('suppliers.destroy', $supplier->id))
            ->assertSessionHasErrors('delete_error');

        $this->assertDatabaseHas('suppliers', ['id' => $supplier->id]);
    }

    public function test_customer_with_returns_is_blocked(): void
    {
        $customer = Customer::create([
            'name' => 'QA Return Customer',
            'number' => '0700112233',
        ]);

        CustomerReturn::create([
            'branch_id' => $this->branch->id,
            'customer_id' => $customer->id,
            'return_number' => 'CR-QA-0001',
            'return_date' => now()->toDateString(),
            'settlement' => 'refund',
            'total_amount' => 0,
            'status' => 'active',
        ]);

        $this->actingAs($this->admin)
            ->delete(route('customers.destroy', $customer->id))
            ->assertSessionHasErrors('delete_error');

        $this->assertDatabaseHas('customers', ['id' => $customer->id]);
    }
}
