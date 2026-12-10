<?php

namespace Tests\Unit;

use App\Models\Product;
use App\Support\Tax;
use Tests\TestCase;

class TaxTest extends TestCase
{
    public function test_inclusive_prices_extract_standard_vat(): void
    {
        $line = Tax::compute(116, Tax::CLASS_STANDARD, inclusive: true);

        $this->assertSame(100.0, $line['net']);
        $this->assertSame(16.0, $line['tax']);
        $this->assertSame(116.0, $line['gross']);
        $this->assertSame(0.16, $line['rate']);
        $this->assertTrue($line['inclusive']);
    }

    public function test_inclusive_rounding_keeps_net_plus_tax_equal_to_gross(): void
    {
        $line = Tax::compute(100, Tax::CLASS_STANDARD, inclusive: true);

        $this->assertSame(86.21, $line['net']);
        $this->assertSame(13.79, $line['tax']);
        $this->assertSame(100.0, $line['gross']);
        $this->assertSame($line['gross'], round($line['net'] + $line['tax'], 2));
    }

    public function test_exclusive_prices_add_vat_on_top(): void
    {
        $line = Tax::compute(100, Tax::CLASS_STANDARD, inclusive: false);

        $this->assertSame(100.0, $line['net']);
        $this->assertSame(16.0, $line['tax']);
        $this->assertSame(116.0, $line['gross']);
    }

    public function test_zero_rated_and_exempt_lines_carry_no_tax(): void
    {
        foreach ([Tax::CLASS_ZERO_RATED, Tax::CLASS_EXEMPT, Tax::CLASS_OUT_OF_SCOPE] as $class) {
            $line = Tax::compute(250, $class, inclusive: true);

            $this->assertSame(0.0, $line['tax'], $class);
            $this->assertSame(250.0, $line['net'], $class);
            $this->assertSame(250.0, $line['gross'], $class);
        }
    }

    public function test_missing_or_unknown_class_falls_back_to_the_company_default(): void
    {
        $this->assertSame(Tax::CLASS_EXEMPT, Tax::compute(100, null, Tax::CLASS_EXEMPT)['class']);
        $this->assertSame(Tax::CLASS_EXEMPT, Tax::compute(100, 'made-up', Tax::CLASS_EXEMPT)['class']);
        $this->assertSame('Exempt', Tax::compute(100, null, Tax::CLASS_EXEMPT)['label']);
    }

    public function test_quantity_and_discount_apply_before_tax_is_extracted(): void
    {
        $line = Tax::compute(50, Tax::CLASS_STANDARD, inclusive: true, quantity: 3, discount: 20);

        $this->assertSame(130.0, $line['gross']);
        $this->assertSame(112.07, $line['net']);
        $this->assertSame(17.93, $line['tax']);
    }

    public function test_options_expose_every_class(): void
    {
        $options = Tax::options();

        $this->assertCount(4, $options);
        $this->assertSame(
            ['standard', 'zero_rated', 'exempt', 'out_of_scope'],
            array_column($options, 'value')
        );
        $this->assertSame(
            ['VAT 16%', 'Zero-rated', 'Exempt', 'Out of scope'],
            array_column($options, 'label')
        );
    }

    private function settings(array $overrides = []): array
    {
        return array_merge([
            'enabled' => true,
            'default_class' => Tax::CLASS_STANDARD,
            'prices_include_tax' => true,
        ], $overrides);
    }

    private function product(?string $class): Product
    {
        return (new Product)->forceFill(['tax_class' => $class]);
    }

    public function test_line_snapshot_stays_untaxed_while_tax_is_off(): void
    {
        $line = Tax::lineSnapshot($this->product(Tax::CLASS_STANDARD), 116, 2, $this->settings(['enabled' => false]));

        $this->assertNull($line['tax_class']);
        $this->assertSame(0.0, $line['tax_rate']);
        $this->assertSame(0.0, $line['tax_amount']);
        $this->assertSame(232.0, $line['net']);
        $this->assertSame(232.0, $line['gross']);
    }

    public function test_line_snapshot_extracts_inclusive_vat_for_the_whole_line(): void
    {
        $line = Tax::lineSnapshot($this->product(Tax::CLASS_STANDARD), 116, 2, $this->settings());

        $this->assertSame(Tax::CLASS_STANDARD, $line['tax_class']);
        $this->assertSame(0.16, $line['tax_rate']);
        $this->assertSame(32.0, $line['tax_amount']);
        $this->assertSame(200.0, $line['net']);
        $this->assertSame(232.0, $line['gross']);
    }

    public function test_line_snapshot_adds_vat_on_top_for_exclusive_prices(): void
    {
        $line = Tax::lineSnapshot(
            $this->product(Tax::CLASS_STANDARD),
            100,
            2,
            $this->settings(['prices_include_tax' => false])
        );

        $this->assertSame(32.0, $line['tax_amount']);
        $this->assertSame(200.0, $line['net']);
        $this->assertSame(232.0, $line['gross']);
    }

    public function test_line_snapshot_keeps_exempt_and_zero_rated_lines_untaxed(): void
    {
        foreach ([Tax::CLASS_ZERO_RATED, Tax::CLASS_EXEMPT, Tax::CLASS_OUT_OF_SCOPE] as $class) {
            $line = Tax::lineSnapshot($this->product($class), 250, 1, $this->settings());

            $this->assertSame($class, $line['tax_class'], $class);
            $this->assertSame(0.0, $line['tax_amount'], $class);
            $this->assertSame(250.0, $line['gross'], $class);
        }
    }

    public function test_line_snapshot_falls_back_to_the_company_default_class(): void
    {
        $line = Tax::lineSnapshot(
            $this->product(null),
            116,
            1,
            $this->settings(['default_class' => Tax::CLASS_EXEMPT])
        );

        $this->assertSame(Tax::CLASS_EXEMPT, $line['tax_class']);
        $this->assertSame(0.0, $line['tax_amount']);
    }

    public function test_line_snapshot_treats_negative_quantities_as_zero(): void
    {
        $line = Tax::lineSnapshot($this->product(Tax::CLASS_STANDARD), 116, -3, $this->settings());

        $this->assertSame(0.0, $line['gross']);
        $this->assertSame(0.0, $line['tax_amount']);
    }
}
