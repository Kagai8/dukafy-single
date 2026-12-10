<?php

namespace App\Support;

use App\Models\Product;
use App\Models\Unit;
use Illuminate\Validation\ValidationException;

/**
 * Quantity arithmetic and the "sold by" guard.
 *
 * Stock quantities are decimal(14,3). Products whose unit is sold by count
 * (Pieces, Packets, Boxes) may only receive whole quantities; weight and
 * volume units accept fractions. The guard rejects the first invalid line and
 * names the product, the unit and the offending value.
 */
final class Quantity
{
    public const SCALE = 3;

    public static function normalize(mixed $value): float
    {
        return round((float) $value, self::SCALE);
    }

    public static function isZero(mixed $value): bool
    {
        return abs((float) $value) < 0.0005;
    }

    public static function isWhole(mixed $value): bool
    {
        $value = (float) $value;

        return abs($value - round($value)) < 0.0005;
    }

    /**
     * 2.500 -> "2.5", 2.000 -> "2", used inside messages.
     */
    public static function format(mixed $value): string
    {
        $text = number_format(self::normalize($value), self::SCALE, '.', '');

        return rtrim(rtrim($text, '0'), '.') ?: '0';
    }

    public static function guardProduct(Product $product, mixed $quantity, string $field, string $label): void
    {
        self::guardUnit($product->unit, $quantity, $field, $label);
    }

    public static function guardProductId(int $productId, mixed $quantity, string $field, string $label): void
    {
        $product = Product::withoutGlobalScopes()->with('unit')->find($productId);

        if ($product) {
            self::guardUnit($product->unit, $quantity, $field, $label);
        }
    }

    public static function guardUnit(?Unit $unit, mixed $quantity, string $field, string $label): void
    {
        if (! $unit || $unit->sellsByMeasure() || self::isWhole($quantity)) {
            return;
        }

        $whole = (string) (int) round((float) $quantity);

        throw ValidationException::withMessages([
            $field => "{$label} is sold in {$unit->name}, so whole quantities only. Enter {$whole} instead of ".self::format($quantity).'.',
        ]);
    }

    /**
     * Reject a quantity that is not positive after normalization.
     */
    public static function guardPositive(mixed $quantity, string $field, string $label): void
    {
        if (self::normalize($quantity) <= 0) {
            throw ValidationException::withMessages([
                $field => "{$label} must be more than zero.",
            ]);
        }
    }
}
