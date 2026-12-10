<?php

namespace Tests\Feature\Qa;

use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: a Barcode-to-PC scan types the digits into a search box, so products,
 * stock and the global palette must all match on the stored barcode.
 */
class BarcodeSearchTest extends QaTestCase
{
    private const BARCODE = '9990000000012';

    protected function setUp(): void
    {
        parent::setUp();

        $this->productA->update(['barcode' => self::BARCODE]);
    }

    public function test_products_list_finds_a_product_by_barcode(): void
    {
        $this->actingAs($this->admin)
            ->get(route('products.index', ['search' => self::BARCODE]))
            ->assertInertia(fn (Assert $page) => $page
                ->component('products/index')
                ->has('products.data', 1)
                ->where('products.data.0.name', 'QA Widget A'));
    }

    public function test_stock_list_finds_a_product_by_barcode(): void
    {
        $this->actingAs($this->admin)
            ->get(route('stocks.index', ['search' => self::BARCODE]))
            ->assertInertia(fn (Assert $page) => $page
                ->component('stocks/index')
                ->has('stocks.data', 2)
                ->where('stocks.data.0.product.name', 'QA Widget A')
                ->where('stocks.data.1.product.name', 'QA Widget A'));
    }

    public function test_global_search_finds_a_product_by_barcode(): void
    {
        $this->actingAs($this->admin)
            ->getJson(route('global-search', ['q' => self::BARCODE]))
            ->assertOk()
            ->assertJsonCount(1, 'products')
            ->assertJsonPath('products.0.id', $this->productA->id)
            ->assertJsonPath('products.0.title', 'QA Widget A');
    }
}
