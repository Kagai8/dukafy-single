<?php

namespace Tests\Feature\Qa;

use App\Models\CompanySetting;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

class TaxSettingsTest extends QaTestCase
{
    private function productPayload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'QA Taxed Product',
            'category_id' => $this->category->id,
            'brand_id' => $this->brand->id,
            'unit_id' => $this->unit->id,
            'supplier_ids' => [$this->supplier->id],
            'retail_price' => 116,
            'buying_price' => 90,
            'is_active' => 1,
            'is_purchasable' => 1,
        ], $overrides);
    }

    private function enableTax(array $overrides = []): void
    {
        $this->actingAs($this->admin)
            ->post(route('company-settings.tax'), array_merge([
                'tax_enabled' => true,
                'vat_registered' => true,
                'vat_number' => 'P051234567X',
                'default_tax_class' => 'standard',
                'prices_include_tax' => true,
            ], $overrides))
            ->assertRedirect();
    }

    public function test_tax_is_off_by_default_and_defaults_to_inclusive_prices(): void
    {
        $settings = CompanySetting::taxSettings();

        $this->assertFalse($settings['enabled']);
        $this->assertFalse($settings['vat_registered']);
        $this->assertNull($settings['vat_number']);
        $this->assertSame('standard', $settings['default_class']);
        $this->assertSame('VAT 16%', $settings['default_class_label']);
        $this->assertTrue($settings['prices_include_tax']);
    }

    public function test_admin_can_enable_tax_and_the_settings_persist(): void
    {
        $this->enableTax([
            'vat_registered' => true,
            'vat_number' => 'P051234567X',
            'default_tax_class' => 'exempt',
            'prices_include_tax' => false,
        ]);

        $settings = CompanySetting::taxSettings();

        $this->assertTrue($settings['enabled']);
        $this->assertTrue($settings['vat_registered']);
        $this->assertSame('P051234567X', $settings['vat_number']);
        $this->assertSame('exempt', $settings['default_class']);
        $this->assertSame('Exempt', $settings['default_class_label']);
        $this->assertFalse($settings['prices_include_tax']);
    }

    public function test_blank_vat_number_is_stored_as_null(): void
    {
        $this->enableTax(['vat_number' => '']);

        $this->assertNull(CompanySetting::taxSettings()['vat_number']);
    }

    public function test_unknown_default_tax_class_is_rejected(): void
    {
        $this->actingAs($this->admin)
            ->post(route('company-settings.tax'), [
                'tax_enabled' => true,
                'vat_registered' => false,
                'vat_number' => null,
                'default_tax_class' => 'super-levy',
                'prices_include_tax' => true,
            ])
            ->assertSessionHasErrors('default_tax_class');

        $this->assertFalse(CompanySetting::taxSettings()['enabled']);
    }

    public function test_tax_settings_require_company_settings_access(): void
    {
        $role = Role::firstOrCreate(
            ['name' => 'qa-no-tax-settings', 'guard_name' => 'web'],
            ['label' => 'QA No Tax Settings', 'is_active' => true],
        );

        $user = User::create([
            'name' => 'QA Tax Clerk',
            'email' => 'qa.tax.clerk@example.test',
            'password' => 'password-123',
            'branch_id' => $this->branch->id,
        ]);
        $user->assignRole($role);

        $this->actingAs($user)
            ->post(route('company-settings.tax'), [
                'tax_enabled' => true,
                'vat_registered' => false,
                'default_tax_class' => 'standard',
                'prices_include_tax' => true,
            ])
            ->assertForbidden();

        $this->assertFalse(CompanySetting::taxSettings()['enabled']);
    }

    public function test_company_settings_page_shares_tax_props(): void
    {
        $this->enableTax();

        $this->actingAs($this->admin)
            ->get(route('company-settings.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tax.enabled', true)
                ->where('tax.default_class', 'standard')
                ->has('taxClasses', 4)
            );
    }

    public function test_product_tax_class_is_saved_on_create(): void
    {
        $this->enableTax();

        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->productPayload(['tax_class' => 'zero_rated']))
            ->assertRedirect(route('products.index'));

        $product = Product::where('name', 'QA Taxed Product')->firstOrFail();

        $this->assertSame('zero_rated', $product->tax_class);
    }

    public function test_blank_product_tax_class_stays_null_and_inherits_the_default(): void
    {
        $this->enableTax();

        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->productPayload(['tax_class' => '']))
            ->assertRedirect(route('products.index'));

        $this->assertNull(Product::where('name', 'QA Taxed Product')->firstOrFail()->tax_class);
    }

    public function test_product_tax_class_is_updated(): void
    {
        $this->enableTax();

        $this->actingAs($this->admin)
            ->put(route('products.update', $this->productA), $this->productPayload([
                'name' => $this->productA->name,
                'tax_class' => 'exempt',
            ]))
            ->assertRedirect();

        $this->assertSame('exempt', $this->productA->fresh()->tax_class);
    }

    public function test_unknown_product_tax_class_is_rejected(): void
    {
        $this->actingAs($this->admin)
            ->post(route('products.store'), $this->productPayload(['tax_class' => 'vat-16']))
            ->assertSessionHasErrors('tax_class');

        $this->assertNull(Product::where('name', 'QA Taxed Product')->first());
    }

    public function test_products_page_shares_tax_props(): void
    {
        $this->actingAs($this->admin)
            ->get(route('products.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('tax.enabled', false)
                ->where('tax.default_class', 'standard')
                ->has('taxClasses', 4)
            );
    }
}
