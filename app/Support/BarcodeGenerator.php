<?php

namespace App\Support;

use App\Models\Product;
use RuntimeException;

/**
 * Internal barcode numbers for products that arrive without a supplier code.
 *
 * Codes are 12 numeric digits in the GS1 "in-store" range (leading 200), so a
 * Code128 label stays numeric and easy to type when a scanner is unavailable.
 */
final class BarcodeGenerator
{
    private const PREFIX = '200';

    public static function generate(): string
    {
        for ($attempt = 0; $attempt < 25; $attempt++) {
            $code = self::PREFIX.str_pad((string) random_int(0, 999_999_999), 9, '0', STR_PAD_LEFT);

            if (! Product::where('barcode', $code)->exists()) {
                return $code;
            }
        }

        throw new RuntimeException('Could not generate a unique barcode.');
    }
}
