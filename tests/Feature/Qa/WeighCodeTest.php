<?php

namespace Tests\Feature\Qa;

use App\Support\WeighCode;
use Tests\TestCase;

/**
 * QA: in-store weigh codes follow the EAN-13 layout scales and scanners use.
 */
class WeighCodeTest extends TestCase
{
    public function test_a_code_round_trips_plu_and_quantity(): void
    {
        $code = WeighCode::make('01234', 1.5);

        $this->assertNotNull($code);
        $this->assertSame(13, strlen($code));
        $this->assertStringStartsWith('2', $code);

        $decoded = WeighCode::decode($code);

        $this->assertSame(1234, $decoded['plu']);
        $this->assertEquals(1.5, $decoded['quantity']);
    }

    public function test_short_plus_are_left_padded(): void
    {
        $decoded = WeighCode::decode(WeighCode::make('42', 0.75));

        $this->assertSame(42, $decoded['plu']);
        $this->assertEquals(0.75, $decoded['quantity']);
    }

    public function test_the_check_digit_matches_the_ean_rule(): void
    {
        $code = WeighCode::make('12345', 2);

        $twelve = substr($code, 0, 12);
        $sum = 0;

        for ($i = 0; $i < 12; $i++) {
            $sum += (int) $twelve[$i] * ($i % 2 === 0 ? 1 : 3);
        }

        $this->assertSame((10 - ($sum % 10)) % 10, (int) substr($code, 12, 1));
    }

    public function test_make_rejects_missing_plus_and_out_of_range_weights(): void
    {
        $this->assertNull(WeighCode::make(null, 1));
        $this->assertNull(WeighCode::make('', 1));
        $this->assertNull(WeighCode::make('123456', 1));
        $this->assertNull(WeighCode::make('1234', 0));
        $this->assertNull(WeighCode::make('1234', 1000));
    }

    public function test_price_mode_codes_round_trip_the_printed_total_in_cents(): void
    {
        $code = WeighCode::make('0042', 60.00, 'price');

        $this->assertSame(13, strlen($code));
        // 60.00 -> 006000 in the six-digit value field.
        $this->assertSame('006000', substr($code, 6, 6));

        $decoded = WeighCode::decode($code, 'price');

        $this->assertSame(42, $decoded['plu']);
        $this->assertEquals(60.00, $decoded['value']);
        $this->assertSame('price', $decoded['mode']);
        $this->assertArrayNotHasKey('quantity', $decoded);
    }

    public function test_the_same_code_decodes_differently_in_each_mode(): void
    {
        $weightCode = WeighCode::make('0042', 0.6);
        $priceCode = WeighCode::make('0042', 60.00, 'price');

        $this->assertNotSame($weightCode, $priceCode);
        $this->assertEquals(0.6, WeighCode::decode($weightCode)['quantity']);
        $this->assertEquals(60.00, WeighCode::decode($priceCode, 'price')['value']);
    }

    public function test_decode_rejects_foreign_or_corrupt_codes(): void
    {
        $code = WeighCode::make('1234', 1.25);

        $this->assertNull(WeighCode::decode(substr($code, 0, 12)), '12 digits is not an EAN-13.');
        $this->assertNull(WeighCode::decode('3'.substr($code, 1)), 'Only the in-store prefix 2 is accepted.');
        $this->assertNull(WeighCode::decode(substr($code, 0, 12).'9'), 'A bad check digit is rejected.');
        $this->assertNull(WeighCode::decode('2001230000004'), 'Zero weight is not a weighed portion.');
    }
}
