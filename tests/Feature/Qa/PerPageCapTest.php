<?php

namespace Tests\Feature\Qa;

use Inertia\Testing\AssertableInertia as Assert;

class PerPageCapTest extends QaTestCase
{
    public function test_oversized_per_page_is_clamped_to_the_cap(): void
    {
        $this->actingAs($this->admin)
            ->get(route('brands.index', ['perPage' => 100000]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('brands/index')
                ->where('filters.perPage', 200)
                ->where('brands.per_page', 200));
    }

    public function test_show_all_sentinel_is_preserved(): void
    {
        $this->actingAs($this->admin)
            ->get(route('brands.index', ['perPage' => -1]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.perPage', -1)
                ->where('brands.per_page', -1));
    }
}
