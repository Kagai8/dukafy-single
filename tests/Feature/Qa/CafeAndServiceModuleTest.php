<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\CompanySetting;
use App\Models\PosSale;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\Stock;
use App\Models\StockAdjustment;
use App\Models\Unit;
use App\Models\User;
use App\Support\ProductCosting;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the separated catalogue screens — goods, services and cafe dishes —
 * share one products table but keep their own screens, validation and maths.
 */
class CafeAndServiceModuleTest extends QaTestCase
{
    private function createService(array $overrides = []): Product
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), array_merge([
                'name' => 'QA Haircut',
                'category_id' => $this->category->id,
                'item_type' => 'service',
                'retail_price' => 300,
                'service_cost' => 100,
                'is_active' => 1,
            ], $overrides))
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('services.index'));

        return Product::where('name', $overrides['name'] ?? 'QA Haircut')->firstOrFail();
    }

    private function createDish(string $name, array $components, float $retail = 700): Product
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), [
                'name' => $name,
                'category_id' => $this->category->id,
                'item_type' => 'recipe',
                'has_bom' => 1,
                'retail_price' => $retail,
                'is_active' => 1,
                'components' => $components,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('cafe.index'));

        return Product::where('name', $name)->firstOrFail();
    }

    private function createStockedService(array $components, float $serviceCost = 100): Product
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), [
                'name' => 'QA Stocked Service',
                'category_id' => $this->category->id,
                'item_type' => 'service',
                'has_bom' => 1,
                'retail_price' => 800,
                'service_cost' => $serviceCost,
                'is_active' => 1,
                'components' => $components,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('services.index'));

        return Product::where('name', 'QA Stocked Service')->firstOrFail();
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

    private function lineCost(PosSale $sale, int $productId): float
    {
        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();

        return (float) SaleItem::where('sale_id', $ledger->id)
            ->where('product_id', $productId)
            ->value('unit_cost');
    }

    public function test_service_is_created_without_any_goods_fields(): void
    {
        $service = $this->createService();

        $this->assertNull($service->brand_id, 'A service must not require a brand.');
        $this->assertNull($service->unit_id, 'A service must not require a stock unit.');
        $this->assertEquals(0, $service->suppliers()->count(), 'A service must not require a supplier.');
        $this->assertSame(
            0,
            Stock::withoutGlobalScopes()->where('product_id', $service->id)->count(),
        );
    }

    public function test_products_screen_only_lists_goods(): void
    {
        $this->withoutVite();

        $this->createService(['name' => 'QA Lean Service']);
        $this->createDish('QA Lean Dish', [['product_id' => $this->productA->id, 'quantity' => 1]]);

        $this->actingAs($this->admin)
            ->get(route('products.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('products/index')
                ->has('products.data', 2)
                ->where('products.data', fn ($rows) => collect($rows)
                    ->pluck('item_type')
                    ->unique()
                    ->values()
                    ->all() === ['goods']));
    }

    public function test_cafe_screen_lists_dishes_and_services_screen_lists_services(): void
    {
        $this->withoutVite();

        $this->createService(['name' => 'QA Screen Service']);
        $this->createDish('QA Screen Dish', [['product_id' => $this->productA->id, 'quantity' => 2]]);

        $this->actingAs($this->admin)
            ->get(route('services.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('services/index')
                ->has('products.data', 1)
                ->where('products.data.0.name', 'QA Screen Service'));

        $this->actingAs($this->admin)
            ->get(route('cafe.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('cafe/index')
                ->has('products.data', 1)
                ->where('products.data.0.name', 'QA Screen Dish')
                ->where('products.data.0.food_cost', fn ($value) => (float) $value === 120.0));
    }

    public function test_service_can_consume_stock_goods_and_price_them_into_cost(): void
    {
        // 2 x A at 60 = 120 in goods, plus 100 of labour.
        $service = $this->createStockedService([
            ['product_id' => $this->productA->id, 'quantity' => 2],
        ]);

        $this->assertTrue($service->has_bom);
        $this->assertSame(1, $service->components()->count());
        $this->assertEquals(220, (float) ProductCosting::unitCost($service));

        $aBefore = $this->qty($this->productA, $this->warehouse);

        $sale = $this->sell([
            ['id' => $service->id, 'qty' => 1, 'price' => 800, 'priceType' => 'retail'],
        ], 800);

        $this->assertSame($aBefore - 2, $this->qty($this->productA, $this->warehouse));
        $this->assertEquals(220, $this->lineCost($sale, $service->id));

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

        $this->assertSame($aBefore, $this->qty($this->productA, $this->warehouse), 'Returning the job puts the goods back.');
    }

    public function test_service_stock_list_only_accepts_goods(): void
    {
        $service = $this->createStockedService([
            ['product_id' => $this->productA->id, 'quantity' => 1],
        ]);

        $dish = $this->createDish('QA Service Dish', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
        ]);

        $update = fn (array $components) => $this->actingAs($this->admin)
            ->put(route('products.update', $service->id), [
                'name' => $service->name,
                'category_id' => $this->category->id,
                'item_type' => 'service',
                'has_bom' => 1,
                'retail_price' => 800,
                'service_cost' => 100,
                'is_active' => 1,
                'components' => $components,
            ]);

        $update([['product_id' => $dish->id, 'quantity' => 1]])
            ->assertSessionHasErrors('components');

        $update([['product_id' => $this->productB->id, 'quantity' => 1, 'is_addon' => 1, 'addon_price' => 50]])
            ->assertSessionHasErrors('components');

        $this->assertSame(
            [$this->productA->id],
            $service->fresh()->components->pluck('component_product_id')->all(),
            'Rejected updates must leave the original stock list untouched.',
        );
    }

    public function test_nested_dishes_cost_and_consume_through_every_level(): void
    {
        // Sauce: 2 x A (2 x 60 = 120).
        $sauce = $this->createDish('QA House Sauce', [
            ['product_id' => $this->productA->id, 'quantity' => 2],
        ], 300);

        // Burger: 1 sauce + 1 B (120 + 150 = 270).
        $burger = $this->createDish('QA House Burger', [
            ['product_id' => $sauce->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 1],
        ], 700);

        $this->assertEquals(120, (float) ProductCosting::unitCost($sauce));
        $this->assertEquals(270, (float) ProductCosting::unitCost($burger));

        $aBefore = $this->qty($this->productA, $this->warehouse);
        $bBefore = $this->qty($this->productB, $this->warehouse);
        $sauceBefore = $this->qty($sauce, $this->warehouse);

        $sale = $this->sell([
            ['id' => $burger->id, 'qty' => 2, 'price' => 700, 'priceType' => 'retail'],
        ], 1400);

        $this->assertSame($aBefore - 4, $this->qty($this->productA, $this->warehouse));
        $this->assertSame($bBefore - 2, $this->qty($this->productB, $this->warehouse));
        $this->assertSame($sauceBefore, $this->qty($sauce, $this->warehouse), 'A sub-dish is never stocked itself.');
        $this->assertEquals(270, $this->lineCost($sale, $burger->id));

        $this->assertSame(
            4,
            (int) StockAdjustment::where('product_id', $this->productA->id)
                ->where('movement_type', 'recipe_consumption')
                ->sum('quantity'),
        );
        $this->assertSame(
            0,
            StockAdjustment::where('product_id', $burger->id)->count(),
        );
    }

    public function test_dish_cannot_contain_itself_or_a_service(): void
    {
        $dish = $this->createDish('QA Loop Dish', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
        ]);

        $this->actingAs($this->admin)
            ->put(route('products.update', $dish->id), [
                'name' => $dish->name,
                'category_id' => $this->category->id,
                'item_type' => 'recipe',
                'has_bom' => 1,
                'retail_price' => 700,
                'is_active' => 1,
                'components' => [
                    ['product_id' => $dish->id, 'quantity' => 1],
                ],
            ])
            ->assertSessionHasErrors('components');

        $service = $this->createService(['name' => 'QA BOM Service']);

        $this->actingAs($this->admin)
            ->put(route('products.update', $dish->id), [
                'name' => $dish->name,
                'category_id' => $this->category->id,
                'item_type' => 'recipe',
                'has_bom' => 1,
                'retail_price' => 700,
                'is_active' => 1,
                'components' => [
                    ['product_id' => $service->id, 'quantity' => 1],
                ],
            ])
            ->assertSessionHasErrors('components');

        $this->assertSame(
            [$this->productA->id],
            $dish->fresh()->components->pluck('component_product_id')->all(),
            'Rejected updates must leave the original bill of materials untouched.',
        );
    }

    public function test_addons_are_priced_on_top_and_not_consumed_by_default(): void
    {
        $dish = $this->createDish('QA Cheese Burger', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 1, 'is_addon' => 1, 'addon_price' => 50],
        ], 400);

        $this->assertEquals(60, (float) ProductCosting::unitCost($dish), 'Add-ons do not inflate the plate cost.');

        $addon = $dish->components->firstWhere('is_addon', true);
        $this->assertNotNull($addon);
        $this->assertEquals(50, (float) $addon->addon_price);

        $bBefore = $this->qty($this->productB, $this->warehouse);

        $this->sell([
            ['id' => $dish->id, 'qty' => 3, 'price' => 400, 'priceType' => 'retail'],
        ], 1200);

        $this->assertSame($bBefore, $this->qty($this->productB, $this->warehouse), 'An unselected add-on must stay in stock.');
    }

    public function test_pos_addon_selection_charges_and_consumes_the_extra(): void
    {
        $dish = $this->createDish('QA Extra Cheese Burger', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 2, 'is_addon' => 1, 'addon_price' => 50],
        ], 400);

        $aBefore = $this->qty($this->productA, $this->warehouse);
        $bBefore = $this->qty($this->productB, $this->warehouse);

        $sale = $this->sell([
            [
                'id' => $dish->id,
                'qty' => 2,
                'price' => 400,
                'priceType' => 'retail',
                'addons' => [$this->productB->id],
            ],
        ], 900);

        $this->assertEquals(900, (float) $sale->total_amount, 'The surcharge is charged per unit.');

        $sold = $sale->items()->firstOrFail();
        $this->assertEquals(450, (float) $sold->unit_price);
        $this->assertSame($this->productB->id, (int) $sold->addons[0]['id']);
        $this->assertEquals(2, (float) $sold->addons[0]['quantity']);

        $this->assertSame($aBefore - 2, $this->qty($this->productA, $this->warehouse));
        $this->assertSame($bBefore - 4, $this->qty($this->productB, $this->warehouse), 'Each sold plate consumes 2 units of the extra.');

        $this->assertEquals(360, $this->lineCost($sale, $dish->id), 'Profit basis includes the extra ingredient cost.');

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $sale->id)
            ->firstOrFail();
        $this->assertSame($this->productB->name, SaleItem::where('sale_id', $ledger->id)->firstOrFail()->addons[0]['name']);
    }

    public function test_pos_rejects_an_extra_the_dish_does_not_offer(): void
    {
        $dish = $this->createDish('QA Plain Burger', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 1, 'is_addon' => 1, 'addon_price' => 50],
        ], 400);

        $bBefore = $this->qty($this->productB, $this->warehouse);

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                [
                    'id' => $dish->id,
                    'qty' => 1,
                    'price' => 400,
                    'priceType' => 'retail',
                    'addons' => [$this->productA->id],
                ],
            ],
            'payments' => [['amount' => 400, 'method' => 'cash']],
        ])->assertSessionHasErrors('cart.0.addons');

        $this->assertSame(0, PosSale::withoutGlobalScopes()->count(), 'A rejected extra must not create a sale.');
        $this->assertSame($bBefore, $this->qty($this->productB, $this->warehouse));
    }

    public function test_pos_return_restores_the_selected_extra(): void
    {
        $dish = $this->createDish('QA Return Burger', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 2, 'is_addon' => 1, 'addon_price' => 50],
        ], 400);

        $sale = $this->sell([
            [
                'id' => $dish->id,
                'qty' => 2,
                'price' => 400,
                'priceType' => 'retail',
                'addons' => [$this->productB->id],
            ],
        ], 900);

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

        $this->assertSame($aAfterSale + 1, $this->qty($this->productA, $this->warehouse));
        $this->assertSame($bAfterSale + 2, $this->qty($this->productB, $this->warehouse), 'The returned plate puts its extra back.');
    }

    public function test_cancelling_a_return_takes_the_extra_back_out(): void
    {
        $dish = $this->createDish('QA Cancelled Return Burger', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 2, 'is_addon' => 1, 'addon_price' => 50],
        ], 400);

        $sale = $this->sell([
            [
                'id' => $dish->id,
                'qty' => 2,
                'price' => 400,
                'priceType' => 'retail',
                'addons' => [$this->productB->id],
            ],
        ], 900);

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

        $return = \App\Models\CustomerReturn::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->actingAs($this->admin)
            ->post(route('returns.cancel', $return->id))
            ->assertSessionHas('success');

        $this->assertSame($aAfterSale, $this->qty($this->productA, $this->warehouse));
        $this->assertSame($bAfterSale, $this->qty($this->productB, $this->warehouse), 'Cancelling the return takes the extra back out.');
    }

    public function test_pos_payload_lists_the_dish_extras_from_the_database(): void
    {
        $this->withoutVite();

        $dish = $this->createDish('QA Payload Burger', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 10, 'is_addon' => 1, 'addon_price' => 50],
        ], 400);

        $this->actingAs($this->admin)
            ->get(route('pos.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('initialProducts', function ($rows) use ($dish) {
                    $row = collect($rows)->firstWhere('id', $dish->id);

                    return $row
                        && $row['addon_options'][0]['id'] === $this->productB->id
                        && (float) $row['addon_options'][0]['quantity'] === 10.0
                        && (float) $row['addon_options'][0]['price'] === 50.0;
                }));
    }

    private function createIngredient(array $overrides = [])
    {
        return $this->actingAs($this->admin)->post(route('cafe.ingredients.store'), array_merge([
            'name' => 'QA Cooking Oil',
            'category_id' => $this->category->id,
            'unit_id' => $this->unit->id,
            'buying_price' => 250,
            'reorder_level' => 10,
            'opening_branch_id' => $this->warehouse->id,
            'opening_quantity' => 20,
            'opening_ack' => 1,
        ], $overrides));
    }

    public function test_ingredient_screen_creates_a_flagged_goods_product_with_opening_stock(): void
    {
        $this->createIngredient(['name' => 'QA Cooking Oil'])
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('cafe.index', ['tab' => 'stock']))
            ->assertSessionHas('flash.success');

        $ingredient = Product::where('name', 'QA Cooking Oil')->firstOrFail();

        $this->assertTrue($ingredient->is_ingredient);
        $this->assertSame(Product::TYPE_GOODS, $ingredient->item_type);
        $this->assertFalse($ingredient->has_bom);
        $this->assertFalse($ingredient->tracks_serial);
        $this->assertEquals(0, $ingredient->retail_price);
        $this->assertNull($ingredient->brand_id);
        $this->assertNull($ingredient->supplier_id);
        $this->assertMatchesRegularExpression('/^P-\d{6}$/', $ingredient->sku);

        $stock = Stock::withoutGlobalScopes()
            ->where('product_id', $ingredient->id)
            ->where('branch_id', $this->warehouse->id)
            ->firstOrFail();
        $this->assertEquals(20, (float) $stock->current_stock);
        $this->assertEquals(20, (float) $stock->opening_stock);
        $this->assertEquals(10, (float) $stock->reorder_level);

        $movement = StockAdjustment::where('product_id', $ingredient->id)
            ->where('movement_type', 'opening_stock')
            ->firstOrFail();
        $this->assertSame('in', $movement->type);
        $this->assertEquals(20, (float) $movement->quantity);

        $this->assertSame(20, $this->qty($ingredient, $this->warehouse));
        $this->assertSame(0, $this->qty($ingredient, $this->branch));
    }

    public function test_ingredient_stock_lists_only_flagged_goods_with_statuses_and_search(): void
    {
        $this->createIngredient(['name' => 'QA Fresh Milk', 'buying_price' => 100]);
        $this->createIngredient([
            'name' => 'QA Coffee Beans',
            'buying_price' => 200,
            'opening_quantity' => 4,
        ]);
        $this->createIngredient([
            'name' => 'QA Paper Cups',
            'buying_price' => 50,
            'opening_branch_id' => null,
            'opening_quantity' => 0,
            'reorder_level' => 0,
        ]);

        $this->createDish('QA Ingredient Dish', [
            ['product_id' => $this->productA->id, 'quantity' => 1],
        ]);

        $this->actingAs($this->admin)
            ->getJson(route('cafe.ingredients', ['branch_id' => $this->warehouse->id]))
            ->assertOk()
            ->assertJsonPath('summary.items', 3)
            ->assertJsonPath('summary.value', fn ($value) => (float) $value === 2800.0)
            ->assertJsonPath('summary.low', 1)
            ->assertJsonPath('summary.out', 1)
            ->assertJsonCount(3, 'rows')
            ->assertJsonPath('rows', function ($rows) {
                $byName = collect($rows)->keyBy('name');

                return $byName->has('QA Fresh Milk')
                    && ! $byName->has('QA Ingredient Dish')
                    && ! $byName->has($this->productA->name)
                    && $byName['QA Fresh Milk']['status'] === 'ok'
                    && $byName['QA Coffee Beans']['status'] === 'low'
                    && $byName['QA Paper Cups']['status'] === 'out'
                    && (float) $byName['QA Coffee Beans']['stock'] === 4.0;
            });

        $this->actingAs($this->admin)
            ->getJson(route('cafe.ingredients', ['branch_id' => $this->warehouse->id, 'search' => 'milk']))
            ->assertOk()
            ->assertJsonCount(1, 'rows')
            ->assertJsonPath('rows.0.name', 'QA Fresh Milk');

        // Default scope for a global user is all branches, so the warehouse
        // opening stock still shows without an explicit branch filter.
        $this->actingAs($this->admin)
            ->getJson(route('cafe.ingredients'))
            ->assertOk()
            ->assertJsonCount(3, 'rows');
    }

    public function test_ingredient_screen_requires_a_stock_branch_acknowledgement_and_valid_unit(): void
    {
        $this->createIngredient(['opening_ack' => null])
            ->assertSessionHasErrors('opening_ack');

        $this->createIngredient(['opening_branch_id' => null])
            ->assertSessionHasErrors('opening_branch_id');

        $office = Branch::create([
            'name' => 'QA Office',
            'code' => 'BR-9001',
            'type' => 'office',
            'address' => 'QA Office Address',
            'holds_stock' => false,
        ]);

        $this->createIngredient(['opening_branch_id' => $office->id])
            ->assertSessionHasErrors('opening_branch_id');

        $wholeUnit = Unit::create([
            'name' => 'QA Whole Pieces',
            'code' => 'QAWC',
            'slug' => 'qa-whole-pieces',
            'sold_by' => Unit::SOLD_BY_COUNT,
        ]);

        $this->createIngredient(['unit_id' => $wholeUnit->id, 'opening_quantity' => 1.5])
            ->assertSessionHasErrors('opening_quantity');

        $this->assertSame(0, Product::where('name', 'QA Cooking Oil')->count());
    }

    public function test_ingredient_screen_is_limited_to_the_users_branch_and_module_toggle(): void
    {
        $clerk = User::factory()->create(['branch_id' => $this->warehouse->id]);
        $clerk->givePermissionTo(['access-products', 'create-product']);

        $payload = [
            'name' => 'QA Clerk Ingredient',
            'category_id' => $this->category->id,
            'unit_id' => $this->unit->id,
            'buying_price' => 100,
            'reorder_level' => 5,
            'opening_quantity' => 10,
            'opening_ack' => 1,
        ];

        $this->actingAs($clerk)
            ->post(route('cafe.ingredients.store'), $payload + ['opening_branch_id' => $this->branch->id])
            ->assertSessionHasErrors('opening_branch_id');

        $this->actingAs($clerk)
            ->post(route('cafe.ingredients.store'), $payload + ['opening_branch_id' => $this->warehouse->id])
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('cafe.index', ['tab' => 'stock']));

        CompanySetting::setModule(CompanySetting::MODULE_RECIPES, false);

        $this->actingAs($this->admin)
            ->get(route('cafe.ingredients'))
            ->assertNotFound();

        $this->actingAs($this->admin)
            ->post(route('cafe.ingredients.store'), $payload + ['opening_branch_id' => $this->warehouse->id])
            ->assertNotFound();
    }

    public function test_variance_compares_sales_against_posted_counts(): void
    {
        $dish = $this->createDish('QA Variance Dish', [
            ['product_id' => $this->productA->id, 'quantity' => 2],
            ['product_id' => $this->productB->id, 'quantity' => 1],
        ], 700);

        $this->sell([
            ['id' => $dish->id, 'qty' => 2, 'price' => 700, 'priceType' => 'retail'],
        ], 1400);

        $this->actingAs($this->admin)
            ->getJson(route('cafe.variance', [
                'from' => now()->subDay()->toDateString(),
                'to' => now()->addDay()->toDateString(),
                'branch_id' => $this->warehouse->id,
            ]))
            ->assertOk()
            ->assertJsonPath('summary.theoretical_usage', fn ($value) => (float) $value === 6.0)
            ->assertJsonCount(2, 'rows')
            ->assertJsonPath('rows.0.signal', 'no_counts');
    }

    public function test_prep_planner_scales_the_bill_of_materials(): void
    {
        $sauce = $this->createDish('QA Prep Sauce', [
            ['product_id' => $this->productA->id, 'quantity' => 2],
        ], 300);

        $dish = $this->createDish('QA Prep Dish', [
            ['product_id' => $sauce->id, 'quantity' => 1],
            ['product_id' => $this->productB->id, 'quantity' => 1],
        ], 700);

        $this->actingAs($this->admin)
            ->getJson(route('cafe.prep', [
                'product_id' => $dish->id,
                'portions' => 3,
                'branch_id' => $this->warehouse->id,
            ]))
            ->assertOk()
            ->assertJsonPath('dish.id', $dish->id)
            ->assertJsonPath('totals.need_cost', fn ($value) => (float) $value === 810.0)
            ->assertJsonPath('totals.short_lines', 0)
            ->assertJsonPath('lines', function ($lines) {
                $byId = collect($lines)->keyBy('product_id');

                return (float) $byId[$this->productA->id]['need'] === 6.0
                    && (float) $byId[$this->productB->id]['need'] === 3.0;
            });
    }
}
