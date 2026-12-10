<?php

namespace Tests\Feature\Qa;

use App\Models\Product;

/**
 * QA: warranty policy survives a catalogue edit, and a serial/IMEI-tracked
 * product cannot be saved without one.
 */
class ProductWarrantyTest extends QaTestCase
{
    private function payload(Product $product, array $overrides = []): array
    {
        return array_merge([
            'name' => $product->name,
            'category_id' => $product->category_id,
            'brand_id' => $product->brand_id,
            'unit_id' => $product->unit_id,
            'supplier_ids' => [$product->supplier_id],
            'retail_price' => $product->retail_price,
            'buying_price' => $product->buying_price,
            'is_active' => 1,
            'is_purchasable' => 1,
            'item_type' => 'goods',
            'tracks_serial' => 0,
            'tracks_batch' => 0,
            'has_bom' => 0,
        ], $overrides);
    }

    public function test_warranty_length_survives_an_edit(): void
    {
        $product = $this->makeProduct('QA Edit Warranty', 500, 450, 400);

        $this->actingAs($this->admin)
            ->put(route('products.update', $product), $this->payload($product, [
                'warranty_type' => 'manufacturer',
                'warranty_months' => 18,
            ]))
            ->assertSessionHasNoErrors();

        $product->refresh();

        $this->assertSame(Product::WARRANTY_MANUFACTURER, $product->warranty_type);
        $this->assertSame(18, $product->warranty_months);
    }

    public function test_serial_product_cannot_be_saved_without_a_warranty(): void
    {
        $product = $this->makeProduct('QA Serial No Warranty', 500, 450, 400);

        $this->actingAs($this->admin)
            ->put(route('products.update', $product), $this->payload($product, [
                'tracks_serial' => 1,
                'warranty_type' => 'none',
                'warranty_months' => 0,
            ]))
            ->assertSessionHasErrors('warranty_type');

        $this->assertFalse((bool) $product->fresh()->tracks_serial);
    }

    public function test_serial_product_requires_a_length_with_the_type(): void
    {
        $product = $this->makeProduct('QA Serial No Months', 500, 450, 400);

        $this->actingAs($this->admin)
            ->put(route('products.update', $product), $this->payload($product, [
                'tracks_serial' => 1,
                'warranty_type' => 'store',
                'warranty_months' => 0,
            ]))
            ->assertSessionHasErrors('warranty_months');
    }

    public function test_turning_serial_tracking_off_clears_the_warranty(): void
    {
        $product = $this->makeProduct('QA Serial To Plain', 500, 450, 400);
        $product->update([
            'tracks_serial' => true,
            'warranty_type' => Product::WARRANTY_STORE,
            'warranty_months' => 12,
        ]);

        $this->actingAs($this->admin)
            ->put(route('products.update', $product), $this->payload($product, [
                'tracks_serial' => 0,
                'warranty_type' => 'none',
                'warranty_months' => 0,
            ]))
            ->assertSessionHasNoErrors();

        $product->refresh();

        $this->assertFalse((bool) $product->tracks_serial);
        $this->assertSame(Product::WARRANTY_NONE, $product->warranty_type);
        $this->assertNull($product->warranty_months);
    }
}
