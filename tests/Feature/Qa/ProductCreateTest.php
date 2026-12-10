<?php

namespace Tests\Feature\Qa;

use App\Models\Product;
use App\Models\Stock;
use App\Models\StockAdjustment;
use App\Models\Unit;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class ProductCreateTest extends QaTestCase
{
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'QA Product Create',
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'unit_id' => $this->unit->id,
            'supplier_ids' => [$this->supplier->id],
            'retail_price' => 120,
            'buying_price' => 90,
            'is_active' => 1,
            'is_purchasable' => 1,
        ], $overrides);
    }

    public function test_create_stores_main_and_gallery_images(): void
    {
        Storage::fake('public');

        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload([
                'new_main_image' => UploadedFile::fake()->image('iphone.jpg'),
                'new_multi_images' => [
                    UploadedFile::fake()->image('front.jpg'),
                    UploadedFile::fake()->image('back.jpg'),
                ],
            ]))
            ->assertRedirect(route('products.index'));

        $product = Product::where('name', 'QA Product Create')->firstOrFail();

        $this->assertNotNull($product->main_image);
        Storage::disk('public')->assertExists($product->main_image);
        $this->assertCount(2, $product->multi_images);
        foreach ($product->multi_images as $path) {
            Storage::disk('public')->assertExists($path);
        }

        $this->assertSame([$this->supplier->id], $product->suppliers()->pluck('suppliers.id')->all());
        $this->assertSame($this->supplier->id, $product->supplier_id);
    }

    public function test_opening_stock_is_posted_once_at_creation(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload([
                'opening_branch_id' => $this->warehouse->id,
                'opening_quantity' => 24,
                'opening_ack' => 1,
            ]))
            ->assertRedirect(route('products.index'));

        $product = Product::where('name', 'QA Product Create')->firstOrFail();

        $stock = Stock::withoutGlobalScopes()
            ->where('product_id', $product->id)
            ->where('branch_id', $this->warehouse->id)
            ->firstOrFail();

        $this->assertSame(24, (int) $stock->current_stock);
        $this->assertSame(24, (int) $stock->opening_stock);

        $ledger = StockAdjustment::where('product_id', $product->id)->get();
        $this->assertCount(1, $ledger);
        $this->assertSame('opening_stock', $ledger->first()->movement_type);
    }

    public function test_opening_stock_requires_acknowledgement(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload([
                'opening_branch_id' => $this->warehouse->id,
                'opening_quantity' => 5,
            ]))
            ->assertSessionHasErrors('opening_ack');

        $this->assertNull(Product::where('name', 'QA Product Create')->first());
    }

    private function kilogram(): Unit
    {
        return Unit::create([
            'name' => 'Kilogram',
            'code' => 'KGS',
            'slug' => 'kilogram',
            'sold_by' => Unit::SOLD_BY_MEASURE,
        ]);
    }

    public function test_scale_code_saves_on_a_weighed_unit(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload([
                'unit_id' => $this->kilogram()->id,
                'plu' => '4011',
            ]))
            ->assertRedirect(route('products.index'));

        $this->assertSame(
            '4011',
            Product::where('name', 'QA Product Create')->firstOrFail()->plu,
        );
    }

    public function test_scale_code_is_rejected_on_a_counted_unit(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload(['plu' => '4011']))
            ->assertSessionHasErrors('plu');

        $this->assertNull(Product::where('name', 'QA Product Create')->first());
    }

    public function test_scale_code_must_be_four_or_five_digits(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload([
                'unit_id' => $this->kilogram()->id,
                'plu' => '401',
            ]))
            ->assertSessionHasErrors('plu');
    }
}
