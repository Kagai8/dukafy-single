<?php

namespace Tests\Feature\Qa;

use App\Models\PosSale;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Stock;
use App\Models\StockAdjustment;
use App\Models\StockSerial;

/**
 * QA: item capabilities — services (no stock), recipes/bill of materials
 * (components consumed on sale) and serial-tracked goods.
 */
class ItemCapabilitiesTest extends QaTestCase
{
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'QA Capability Item',
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'unit_id' => $this->unit->id,
            'supplier_ids' => [$this->supplier->id],
            'retail_price' => 500,
            'buying_price' => 0,
            'is_active' => 1,
            'is_purchasable' => 1,
        ], $overrides);
    }

    private function createProduct(array $overrides = []): Product
    {
        $isService = ($overrides['item_type'] ?? null) === Product::TYPE_SERVICE;
        $isRecipe = ! $isService
            && (($overrides['item_type'] ?? null) === Product::TYPE_RECIPE
                || ! empty($overrides['has_bom']));

        $redirect = $isRecipe
            ? route('cafe.index')
            : ($isService ? route('services.index') : route('products.index'));

        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload($overrides))
            ->assertRedirect($redirect);

        return Product::where('name', $overrides['name'] ?? 'QA Capability Item')->firstOrFail();
    }

    private function sell(array $lines, float $tendered): PosSale
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => $lines,
            'payments' => [['amount' => $tendered, 'method' => 'cash']],
        ])->assertRedirect();

        return PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function unitCostFor(PosSale $sale, int $productId): float
    {
        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();

        return (float) SaleItem::where('sale_id', $ledger->id)
            ->where('product_id', $productId)
            ->value('unit_cost');
    }

    public function test_service_is_created_without_stock_and_sells_without_inventory(): void
    {
        $service = $this->createProduct([
            'name' => 'QA Brake Labour',
            'item_type' => 'service',
            'service_cost' => 200,
            'opening_branch_id' => $this->warehouse->id,
            'opening_quantity' => 5,
            'opening_ack' => 1,
        ]);

        $this->assertSame(Product::TYPE_SERVICE, $service->item_type);
        $this->assertEquals(200, (float) $service->service_cost);
        $this->assertSame(0, $this->qty($service, $this->warehouse), 'A service must not take opening stock.');
        $this->assertSame(
            0,
            Stock::withoutGlobalScopes()->where('product_id', $service->id)->count(),
        );

        $sale = $this->sell([
            ['id' => $service->id, 'qty' => 2, 'price' => 500, 'priceType' => 'retail'],
        ], 1000);

        $this->assertSame('completed', $sale->status);
        $this->assertEquals(200, $this->unitCostFor($sale, $service->id), 'Service cost is the profit basis.');
        $this->assertSame(0, $this->qty($service, $this->warehouse));
        $this->assertSame(
            0,
            StockAdjustment::where('product_id', $service->id)->count(),
            'Selling a service must not write a stock ledger row.',
        );
    }

    public function test_recipe_sale_consumes_components_and_snapshots_component_cost(): void
    {
        $recipe = $this->createProduct([
            'name' => 'QA Engine Service Kit',
            'retail_price' => 1000,
            'has_bom' => 1,
            'components' => [
                ['product_id' => $this->productA->id, 'quantity' => 2],
                ['product_id' => $this->productB->id, 'quantity' => 1],
            ],
        ]);

        $this->assertTrue($recipe->has_bom);
        $this->assertCount(2, $recipe->fresh()->components);

        $aBefore = $this->qty($this->productA, $this->warehouse);
        $bBefore = $this->qty($this->productB, $this->warehouse);

        $sale = $this->sell([
            ['id' => $recipe->id, 'qty' => 3, 'price' => 1000, 'priceType' => 'retail'],
        ], 3000);

        $this->assertSame($aBefore - 6, $this->qty($this->productA, $this->warehouse));
        $this->assertSame($bBefore - 3, $this->qty($this->productB, $this->warehouse));
        $this->assertSame(0, $this->qty($recipe, $this->warehouse), 'The recipe parent itself is never stocked.');

        // 2 x 60 + 1 x 150 = 270 per recipe line.
        $this->assertEquals(270, $this->unitCostFor($sale, $recipe->id));

        $this->assertSame(
            6,
            (int) StockAdjustment::where('product_id', $this->productA->id)
                ->where('movement_type', 'recipe_consumption')
                ->sum('quantity'),
        );
        $this->assertSame(
            0,
            StockAdjustment::where('product_id', $recipe->id)->count(),
        );
    }

    public function test_pos_return_of_a_recipe_restores_its_components(): void
    {
        $recipe = $this->createProduct([
            'name' => 'QA Catering Platter',
            'retail_price' => 800,
            'has_bom' => 1,
            'components' => [
                ['product_id' => $this->productA->id, 'quantity' => 2],
                ['product_id' => $this->productB->id, 'quantity' => 1],
            ],
        ]);

        $sale = $this->sell([
            ['id' => $recipe->id, 'qty' => 2, 'price' => 800, 'priceType' => 'retail'],
        ], 1600);

        $aAfterSale = $this->qty($this->productA, $this->warehouse);
        $bAfterSale = $this->qty($this->productB, $this->warehouse);
        $item = $sale->items()->firstOrFail();

        $this->actingAs($this->admin)->post(route('returns.store'), [
            'branch_id' => $sale->branch_id,
            'source_type' => 'pos',
            'source_id' => $sale->id,
            'settlement' => 'refund',
            'refund_method' => 'cash',
            'items' => [
                [
                    'product_id' => $item->product_id,
                    'item_id' => $item->id,
                    'quantity' => 1,
                    'disposition' => 'restore',
                ],
            ],
        ])->assertSessionHas('success');

        $this->assertSame($aAfterSale + 2, $this->qty($this->productA, $this->warehouse));
        $this->assertSame($bAfterSale + 1, $this->qty($this->productB, $this->warehouse));
    }

    public function test_recipe_rejects_serial_tracking_and_requires_components(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload([
                'name' => 'QA Bad Recipe',
                'has_bom' => 1,
                'tracks_serial' => 1,
                'components' => [
                    ['product_id' => $this->productA->id, 'quantity' => 1],
                ],
            ]))
            ->assertSessionHasErrors('tracks_serial');

        $this->assertNull(Product::where('name', 'QA Bad Recipe')->first());

        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->payload([
                'name' => 'QA Empty Recipe',
                'has_bom' => 1,
            ]))
            ->assertSessionHasErrors('components');

        $this->assertNull(Product::where('name', 'QA Empty Recipe')->first());
    }

    public function test_serial_product_needs_one_serial_per_unit_at_the_pos(): void
    {
        $device = $this->createProduct([
            'name' => 'QA Serialised Phone',
            'retail_price' => 30000,
            'buying_price' => 25000,
            'tracks_serial' => 1,
            'warranty_type' => 'store',
            'warranty_months' => 12,
            'opening_branch_id' => $this->warehouse->id,
            'opening_quantity' => 10,
            'opening_serials' => array_map(fn ($i) => 'IMEI-QA-'.str_pad((string) $i, 4, '0', STR_PAD_LEFT), range(1, 10)),
            'opening_ack' => 1,
        ]);

        $before = $this->qty($device, $this->warehouse);
        $this->assertSame(10, $before);
        $this->assertSame(10, StockSerial::where('product_id', $device->id)->where('status', StockSerial::STATUS_IN_STOCK)->count());

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $device->id, 'qty' => 2, 'price' => 30000, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 60000, 'method' => 'cash']],
        ])->assertSessionHasErrors('cart.0.serials');

        $this->assertSame($before, $this->qty($device, $this->warehouse), 'A rejected sale must not move stock.');

        $sale = $this->sell([
            [
                'id' => $device->id,
                'qty' => 2,
                'price' => 30000,
                'priceType' => 'retail',
                'serials' => ['IMEI-QA-0001', 'IMEI-QA-0002'],
            ],
        ], 60000);

        $this->assertSame($before - 2, $this->qty($device, $this->warehouse));
        $this->assertSame(
            2,
            StockSerial::where('product_id', $device->id)
                ->where('status', StockSerial::STATUS_SOLD)
                ->count(),
        );
        $this->assertSame(
            'IMEI-QA-0001',
            StockSerial::where('product_id', $device->id)->orderBy('serial_no')->value('serial_no'),
        );
        $this->assertEquals(25000, $this->unitCostFor($sale, $device->id));
    }

    public function test_service_flags_are_normalised_to_no_stock_tracking(): void
    {
        $service = $this->createProduct([
            'name' => 'QA Salon Wash',
            'item_type' => 'service',
            'service_cost' => 50,
            'tracks_serial' => 1,
            'tracks_batch' => 1,
            'has_bom' => 1,
        ]);

        $service->refresh();
        $this->assertFalse((bool) $service->tracks_serial);
        $this->assertFalse((bool) $service->tracks_batch);
        $this->assertFalse((bool) $service->has_bom);
    }
}
