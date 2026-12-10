<?php

namespace Tests\Feature\Qa;

use App\Models\CompanySetting;
use App\Models\PosSale;
use App\Models\PosSaleItem;
use App\Models\Product;
use App\Models\Unit;
use App\Support\WeighCode;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: weighed selling — fractional POS lines, scale labels and PLU export,
 * all behind the company-level weighed-sales module switch.
 */
class WeighedSalesTest extends QaTestCase
{
    private Unit $kilogram;

    private Product $rice;

    protected function setUp(): void
    {
        parent::setUp();

        $this->kilogram = Unit::create([
            'name' => 'Kilogram',
            'code' => 'KG',
            'slug' => 'kilogram',
            'sold_by' => Unit::SOLD_BY_MEASURE,
        ]);

        $this->rice = $this->makeProduct('QA Rice', 120, 100, 80);
        $this->rice->update(['unit_id' => $this->kilogram->id, 'plu' => '01234']);
        $this->stockAt($this->rice, $this->warehouse, 10);
    }

    public function test_pos_accepts_a_fractional_weight_line_and_deducts_exactly(): void
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->rice->id, 'qty' => 1.5, 'price' => 120, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 180, 'method' => 'cash']],
        ])->assertRedirect()->assertSessionHasNoErrors();

        $sale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
        $item = PosSaleItem::withoutGlobalScopes()->where('pos_sale_id', $sale->id)->firstOrFail();

        $this->assertEquals(180, (float) $sale->total_amount);
        $this->assertEquals(1.5, (float) $item->quantity);
        $this->assertEquals(180, (float) $item->sub_total);

        $stock = \App\Models\Stock::withoutGlobalScopes()
            ->where('product_id', $this->rice->id)
            ->where('branch_id', $this->warehouse->id)
            ->firstOrFail();

        $this->assertEquals(8.5, (float) $stock->current_stock);
    }

    public function test_pos_still_rejects_a_fraction_on_a_counted_product(): void
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'parked',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => 1.5, 'price' => 100, 'priceType' => 'retail'],
            ],
        ])->assertSessionHasErrors('cart.0.qty');

        $this->assertSame(0, PosSale::withoutGlobalScopes()->count());
    }

    public function test_pos_payload_carries_unit_and_scale_identity(): void
    {
        $this->actingAs($this->admin)
            ->get('/pos')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('weighedSales.enabled', true)
                ->where('initialProducts.2.plu', '01234')
                ->where('initialProducts.2.unit_sold_by', 'measure')
                ->where('initialProducts.2.unit_name', 'Kilogram')
            );
    }

    public function test_scale_label_sheet_renders_a_weigh_code_and_portion_price(): void
    {
        $code = WeighCode::make('01234', 0.5);

        $this->actingAs($this->admin)
            ->get(route('products.scale-labels', [
                'ids' => [$this->rice->id],
                'weights' => [$this->rice->id => 0.5],
            ]))
            ->assertOk()
            ->assertSee('data-barcode="'.$code.'"', false)
            ->assertSee('KES 60.00')
            ->assertDontSee('sold by count');
    }

    public function test_scale_label_sheet_reports_counted_products_as_skipped(): void
    {
        $this->actingAs($this->admin)
            ->get(route('products.scale-labels', ['ids' => [$this->productA->id]]))
            ->assertOk()
            ->assertSee('sold by count');
    }

    public function test_plu_export_streams_measured_products_only(): void
    {
        $response = $this->actingAs($this->admin)->get(route('products.plu-export'));

        $response->assertOk();
        $csv = $response->streamedContent();

        $this->assertStringContainsString('01234', $csv);
        $this->assertStringContainsString('QA Rice', $csv);
        $this->assertStringNotContainsString('QA Widget A', $csv);
    }

    private function usePriceLabels(float $minimum = 50): void
    {
        $this->actingAs($this->admin)
            ->post(route('company-settings.scale'), [
                'value_mode' => CompanySetting::SCALE_MODE_PRICE,
                'minimum_charge' => $minimum,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();
    }

    public function test_scale_settings_save_and_reach_the_company_settings_page(): void
    {
        $this->usePriceLabels(50);

        $this->assertSame(CompanySetting::SCALE_MODE_PRICE, CompanySetting::scaleSettings()['mode']);
        $this->assertEquals(50, CompanySetting::scaleSettings()['minimum_charge']);

        $this->actingAs($this->admin)
            ->get('/company-settings')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('scale.mode', 'price')
                ->where('scale.minimum_charge', 50)
            );
    }

    public function test_price_mode_labels_encode_the_total_including_the_minimum_charge(): void
    {
        $this->usePriceLabels(50);

        // 0.1 kg of QA Rice is 12.00, below the 50.00 minimum charge.
        $code = WeighCode::make('01234', 50, CompanySetting::SCALE_MODE_PRICE);

        $this->actingAs($this->admin)
            ->get(route('products.scale-labels', [
                'ids' => [$this->rice->id],
                'weights' => [$this->rice->id => 0.1],
            ]))
            ->assertOk()
            ->assertSee('data-barcode="'.$code.'"', false)
            ->assertSee('KES 50.00')
            ->assertSee('min charge');
    }

    public function test_price_mode_plu_export_describes_the_encoded_value(): void
    {
        $this->usePriceLabels(50);

        $csv = $this->actingAs($this->admin)
            ->get(route('products.plu-export'))
            ->assertOk()
            ->streamedContent();

        $this->assertStringContainsString('Total price (cents)', $csv);
        $this->assertStringContainsString('50.00', $csv);
        $this->assertStringContainsString(WeighCode::make('01234', 120, 'price'), $csv);
    }

    public function test_an_unknown_label_mode_is_rejected(): void
    {
        $this->actingAs($this->admin)
            ->post(route('company-settings.scale'), [
                'value_mode' => 'both',
                'minimum_charge' => 10,
            ])
            ->assertSessionHasErrors('value_mode');
    }

    public function test_disabling_the_module_hides_and_blocks_the_scale_tools(): void
    {
        $this->actingAs($this->admin)
            ->post(route('company-settings.modules'), [
                'module' => CompanySetting::MODULE_WEIGHED_SALES,
                'enabled' => false,
            ])
            ->assertRedirect();

        $this->assertFalse(CompanySetting::moduleOn(CompanySetting::MODULE_WEIGHED_SALES));

        $this->actingAs($this->admin)
            ->get(route('products.scale-labels', ['ids' => [$this->rice->id]]))
            ->assertForbidden();
        $this->actingAs($this->admin)
            ->get(route('products.plu-export'))
            ->assertForbidden();

        $this->actingAs($this->admin)
            ->get('/products')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('weighedSales.enabled', false)
            );

        $this->actingAs($this->admin)
            ->post(route('company-settings.modules'), [
                'module' => CompanySetting::MODULE_WEIGHED_SALES,
                'enabled' => true,
            ])
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get(route('products.plu-export'))
            ->assertOk();
    }
}
