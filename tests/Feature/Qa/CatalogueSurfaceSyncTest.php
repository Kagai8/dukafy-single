<?php

namespace Tests\Feature\Qa;

use App\Models\CompanySetting;
use App\Models\CustomerReturn;
use App\Models\CustomerReturnItem;
use App\Models\PosSaleItem;
use App\Models\Product;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: switching the services or recipes catalogue on/off must reach every
 * surface that reads the products table — dashboard, POS, global search and
 * the finance maths for returned service lines.
 */
class CatalogueSurfaceSyncTest extends QaTestCase
{
    private function catalogueItem(string $name, string $type, array $overrides = []): Product
    {
        return Product::create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name),
            'sku' => strtoupper(Str::slug($name, '-')),
            'category_id' => $this->category->id,
            'unit_id' => $this->unit->id,
            'item_type' => $type,
            'has_bom' => $type === Product::TYPE_RECIPE,
            'retail_price' => 500,
            'buying_price' => 0,
            'service_cost' => $type === Product::TYPE_SERVICE ? 100 : null,
            'is_active' => true,
            'is_purchasable' => false,
        ], $overrides));
    }

    public function test_global_search_routes_each_catalogue_type_to_its_own_screen(): void
    {
        $service = $this->catalogueItem('QA Haircut', Product::TYPE_SERVICE);
        $dish = $this->catalogueItem('QA Pilau', Product::TYPE_RECIPE);

        $this->actingAs($this->admin)
            ->getJson(route('global-search', ['q' => 'QA']))
            ->assertOk()
            ->assertJsonFragment(['id' => $this->productA->id, 'type' => 'product'])
            ->assertJsonFragment(['id' => $service->id, 'type' => 'service'])
            ->assertJsonFragment(['id' => $dish->id, 'type' => 'dish']);

        $payload = $this->getJson(route('global-search', ['q' => 'QA']))->json('products');
        $byId = collect($payload)->keyBy('id');

        $this->assertStringStartsWith('/products?search=', $byId[$this->productA->id]['url']);
        $this->assertStringStartsWith('/services?search=', $byId[$service->id]['url']);
        $this->assertStringStartsWith('/cafe?search=', $byId[$dish->id]['url']);
        $this->assertNull($byId[$service->id]['stock']);
    }

    public function test_global_search_hides_catalogues_whose_module_is_off_but_still_finds_ingredients(): void
    {
        $service = $this->catalogueItem('QA Massage', Product::TYPE_SERVICE);
        $ingredient = $this->catalogueItem('QA Secret Spice', Product::TYPE_GOODS, ['is_ingredient' => true]);

        CompanySetting::setModule(CompanySetting::MODULE_SERVICES, false);

        $this->actingAs($this->admin)
            ->getJson(route('global-search', ['q' => 'QA Massage']))
            ->assertOk()
            ->assertJsonCount(0, 'products');

        // Ingredients stay normal goods and remain searchable from the goods
        // list even though the till will never offer them for sale.
        $this->actingAs($this->admin)
            ->getJson(route('global-search', ['q' => 'Secret Spice']))
            ->assertOk()
            ->assertJsonFragment([
                'id' => $ingredient->id,
                'type' => 'product',
                'url' => '/products?search=Secret+Spice',
            ]);

        CompanySetting::setModule(CompanySetting::MODULE_SERVICES, true);

        $this->actingAs($this->admin)
            ->getJson(route('global-search', ['q' => 'QA Massage']))
            ->assertOk()
            ->assertJsonFragment(['id' => $service->id]);
    }

    public function test_dashboard_active_count_follows_enabled_catalogues_and_ignores_ingredients(): void
    {
        $this->catalogueItem('QA Facial', Product::TYPE_SERVICE);
        $this->catalogueItem('QA Soup', Product::TYPE_RECIPE);
        $this->catalogueItem('QA Hidden Spice', Product::TYPE_GOODS, ['is_ingredient' => true]);

        $this->actingAs($this->admin)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stats.active_products', 4));

        CompanySetting::setModule(CompanySetting::MODULE_SERVICES, false);
        CompanySetting::setModule(CompanySetting::MODULE_RECIPES, false);

        $this->actingAs($this->admin)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stats.active_products', 2));
    }

    public function test_pos_catalogue_and_sale_guard_follow_module_toggles(): void
    {
        $service = $this->catalogueItem('QA Grooming', Product::TYPE_SERVICE);
        $this->catalogueItem('QA Retired Widget', Product::TYPE_GOODS, ['is_active' => false]);
        $this->catalogueItem('QA Chilli', Product::TYPE_GOODS, ['is_ingredient' => true]);

        CompanySetting::setModule(CompanySetting::MODULE_RECIPES, false);
        CompanySetting::setModule(CompanySetting::MODULE_SERVICES, false);

        $this->actingAs($this->admin)
            ->get(route('pos.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('initialProducts', function ($products) {
                    $names = collect($products)->pluck('name');

                    return $names->contains('QA Widget A')
                        && ! $names->contains('QA Grooming')
                        && ! $names->contains('QA Retired Widget')
                        && ! $names->contains('QA Chilli');
                }));

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'parked',
            'cart' => [
                ['id' => $service->id, 'qty' => 1, 'price' => 500, 'priceType' => 'retail'],
            ],
        ])->assertSessionHasErrors('cart.0.id');
    }

    public function test_returned_service_uses_sale_line_cost_snapshot_in_profit_and_loss(): void
    {
        $service = $this->catalogueItem('QA Spa Day', Product::TYPE_SERVICE, ['service_cost' => 100]);

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $service->id, 'qty' => 1, 'price' => 500, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 500, 'method' => 'cash']],
        ])->assertRedirect();

        $posItem = PosSaleItem::query()->where('product_id', $service->id)->latest('id')->firstOrFail();

        $return = CustomerReturn::withoutGlobalScopes()->create([
            'branch_id' => $this->admin->branch_id ?? $this->warehouse->id,
            'customer_id' => $this->walkIn->id,
            'user_id' => $this->admin->id,
            'return_number' => 'CR-QA-0001',
            'return_date' => now()->toDateString(),
            'reason' => 'QA full return',
            'settlement' => CustomerReturn::SETTLEMENT_REFUND,
            'total_amount' => 500,
            'status' => CustomerReturn::STATUS_ACTIVE,
        ]);

        CustomerReturnItem::create([
            'customer_return_id' => $return->id,
            'product_id' => $service->id,
            'pos_sale_item_id' => $posItem->id,
            'quantity' => 1,
            'unit_price' => 500,
            'amount' => 500,
            'disposition' => CustomerReturn::DISPOSITION_RESTORE,
        ]);

        $this->actingAs($this->admin)
            ->get(route('reports.index', [
                'section' => 'monthly_close',
                'from' => now()->toDateString(),
                'to' => now()->toDateString(),
                'branch' => 'all',
            ]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('reports/index')
                // Fully returned: revenue is 0 and the service cost (100) must
                // be reversed with it, so gross profit is exactly 0.
                ->where('payload.cards.0.value', fn ($value) => abs((float) $value) < 0.01)
                ->where('payload.cards.1.value', fn ($value) => abs((float) $value) < 0.01));

        $this->actingAs($this->admin)
            ->get(route('financial-reports.index', [
                'tab' => 'profit_loss',
                'start_date' => now()->toDateString(),
                'end_date' => now()->toDateString(),
                'branch_id' => 'all',
            ]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('stats.total_revenue', fn ($value) => abs((float) $value) < 0.01)
                ->where('stats.total_cost', fn ($value) => abs((float) $value) < 0.01));
    }
}
