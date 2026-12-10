<?php

namespace App\Support;

use App\Models\CompanySetting;

/**
 * In-store weighing barcode.
 *
 * 13 digits in the EAN-13 layout every scanner already emits:
 *   2 | PPPPP | VVVVVV | C
 *   - 2       in-store / variable-measure prefix
 *   - PPPPP   five-digit PLU, left-padded
 *   - VVVVVV  the variable part, in the shop's configured mode:
 *               weight -> thousandths (0.5 kg -> 000500)
 *               price  -> cents of the printed total (KES 60 -> 006000)
 *   - C       EAN check digit over the first twelve digits
 *
 * Standalone label scales usually print the total price they computed
 * themselves (including their minimum charge), so the value mode is a
 * company setting the shop matches to the scale's own programming.
 */
final class WeighCode
{
    public const PREFIX = '2';

    public const WEIGHT_DIVISOR = 1000;

    public const PRICE_DIVISOR = 100;

    public static function make(
        ?string $plu,
        float $value,
        string $mode = CompanySetting::SCALE_MODE_WEIGHT
    ): ?string {
        $plu = preg_replace('/\D/', '', (string) $plu);

        if ($plu === '' || strlen($plu) > 5) {
            return null;
        }

        $units = $mode === CompanySetting::SCALE_MODE_PRICE
            ? (int) round(Quantity::normalize($value) * self::PRICE_DIVISOR)
            : (int) round(Quantity::normalize($value) * self::WEIGHT_DIVISOR);

        if ($units < 1 || $units > 999999) {
            return null;
        }

        $body = self::PREFIX
            .str_pad($plu, 5, '0', STR_PAD_LEFT)
            .str_pad((string) $units, 6, '0', STR_PAD_LEFT);

        return $body.self::checkDigit($body);
    }

    /**
     * @return array{plu: int, value: float, quantity?: float, mode: string}|null
     */
    public static function decode(
        string $code,
        string $mode = CompanySetting::SCALE_MODE_WEIGHT
    ): ?array {
        $code = trim($code);

        if (! preg_match('/^\d{13}$/', $code) || ! str_starts_with($code, self::PREFIX)) {
            return null;
        }

        if (self::checkDigit(substr($code, 0, 12)) !== (int) substr($code, 12, 1)) {
            return null;
        }

        $units = (int) substr($code, 6, 6);

        if ($units < 1) {
            return null;
        }

        $divisor = $mode === CompanySetting::SCALE_MODE_PRICE
            ? self::PRICE_DIVISOR
            : self::WEIGHT_DIVISOR;

        $decoded = [
            'plu' => (int) substr($code, 1, 5),
            'value' => $units / $divisor,
            'mode' => $mode,
        ];

        if ($mode !== CompanySetting::SCALE_MODE_PRICE) {
            $decoded['quantity'] = $decoded['value'];
        }

        return $decoded;
    }

    public static function checkDigit(string $twelve): int
    {
        $sum = 0;

        for ($i = 0; $i < 12; $i++) {
            $sum += (int) $twelve[$i] * ($i % 2 === 0 ? 1 : 3);
        }

        return (10 - ($sum % 10)) % 10;
    }
}
