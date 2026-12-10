<?php

namespace Tests\Feature\Qa;

use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: list-screen searches must ignore letter case on PostgreSQL.
 */
class CaseInsensitiveSearchTest extends QaTestCase
{
    public function test_list_searches_ignore_letter_case(): void
    {
        $this->actingAs($this->admin)
            ->get('/brands?search='.urlencode('qa brand'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('brands/index')
                ->where('filteredCount', 1)
                ->where('brands.data.0.name', 'QA Brand')
            );

        $this->actingAs($this->admin)
            ->get('/products?search='.urlencode('qa widget'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('products/index')
                ->where('filteredCount', 2)
                ->where('products.data', fn ($rows) => collect($rows)->pluck('name')->sort()->values()->all() === ['QA Widget A', 'QA Widget B'])
            );

        $this->actingAs($this->admin)
            ->get('/suppliers?search='.urlencode('qa supplier'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('suppliers/index')
                ->where('filteredCount', 1)
                ->where('suppliers.data.0.name', 'QA Supplier')
            );

        $this->actingAs($this->admin)
            ->get('/customers?search='.urlencode('qa retail'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('customers/index')
                ->where('filteredCount', 1)
                ->where('customers.data.0.name', 'QA Retail Customer')
            );
    }
}
