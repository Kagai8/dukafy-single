<?php

namespace Tests\Feature\Qa;

use App\Models\Product;
use App\Models\StockAdjustmentRequest;
use App\Models\Unit;
use App\Support\Quantity;
use Illuminate\Validation\ValidationException;

class QuantityGuardTest extends QaTestCase
{
    protected Unit $measureUnit;

    protected Product $measuredProduct;

    protected function setUp(): void
    {
        parent::setUp();

        $this->measureUnit = Unit::create([
            'name' => 'Kilogram',
            'code' => 'KG',
            'slug' => 'kilogram',
            'sold_by' => Unit::SOLD_BY_MEASURE,
        ]);

        $this->measuredProduct = Product::create([
            'name' => 'QA Apples',
            'slug' => 'qa-apples',
            'sku' => 'QA-APPLES',
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'unit_id' => $this->measureUnit->id,
            'supplier_id' => $this->supplier->id,
            'retail_price' => 200,
            'wholesale_price' => 180,
            'special_price' => 200,
            'buying_price' => 150,
            'is_active' => true,
            'is_purchasable' => true,
        ]);
    }

    public function test_counted_units_reject_fractions_and_name_the_unit(): void
    {
        $this->expectException(ValidationException::class);

        try {
            Quantity::guardProduct($this->productA, 2.4, 'quantity', $this->productA->name);
        } catch (ValidationException $e) {
            $message = $e->errors()['quantity'][0];

            $this->assertStringContainsString('Pieces', $message);
            $this->assertStringContainsString('whole quantities', $message);
            $this->assertStringContainsString('Enter 2 instead of 2.4', $message);

            throw $e;
        }
    }

    public function test_counted_units_accept_whole_quantities(): void
    {
        Quantity::guardProduct($this->productA, 2, 'quantity', $this->productA->name);
        Quantity::guardProduct($this->productA, 2.0, 'quantity', $this->productA->name);

        $this->assertTrue(Quantity::isWhole(2.0));
    }

    public function test_measured_units_accept_fractions(): void
    {
        Quantity::guardProduct($this->measuredProduct, 2.5, 'quantity', $this->measuredProduct->name);

        $this->assertFalse(Quantity::isWhole(2.5));
        $this->assertSame(2.5, Quantity::normalize(2.4999));
        $this->assertSame('2.5', Quantity::format(2.5));
        $this->assertSame('2', Quantity::format(2.0));
    }

    public function test_adjustment_request_rejects_a_fraction_for_a_counted_product(): void
    {
        $this->actingAs($this->admin)
            ->post(route('stock-adjustment-requests.store'), [
                'branch_id' => $this->warehouse->id,
                'product_id' => $this->productA->id,
                'adjustment_reason_id' => $this->reasonId('Damaged'),
                'quantity' => 1.5,
            ])
            ->assertSessionHasErrors('quantity');

        $this->assertSame(
            0,
            StockAdjustmentRequest::withoutGlobalScopes()->count(),
            'A rejected line must not leave a draft request behind.'
        );
    }

    public function test_adjustment_request_accepts_a_fraction_for_a_measured_product(): void
    {
        $this->actingAs($this->admin)
            ->post(route('stock-adjustment-requests.store'), [
                'branch_id' => $this->warehouse->id,
                'product_id' => $this->measuredProduct->id,
                'adjustment_reason_id' => $this->reasonId('Damaged'),
                'quantity' => 2.5,
            ])
            ->assertRedirect();

        $request = StockAdjustmentRequest::withoutGlobalScopes()->firstOrFail();

        $this->assertSame('in', $request->type);
        $this->assertSame(2.5, $request->quantity);
    }

    public function test_zero_quantity_is_rejected_but_a_negative_still_means_outbound(): void
    {
        $this->actingAs($this->admin)
            ->post(route('stock-adjustment-requests.store'), [
                'branch_id' => $this->warehouse->id,
                'product_id' => $this->productA->id,
                'adjustment_reason_id' => $this->reasonId('Damaged'),
                'quantity' => 0,
            ])
            ->assertSessionHasErrors('quantity');

        $this->actingAs($this->admin)
            ->post(route('stock-adjustment-requests.store'), [
                'branch_id' => $this->warehouse->id,
                'product_id' => $this->productA->id,
                'adjustment_reason_id' => $this->reasonId('Damaged'),
                'quantity' => -5,
            ])
            ->assertRedirect();

        $request = StockAdjustmentRequest::withoutGlobalScopes()->firstOrFail();

        $this->assertSame('out', $request->type);
        $this->assertSame(5.0, $request->quantity);
    }
}
