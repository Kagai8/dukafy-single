<?php

namespace App\Support;

final class ThermalPaper
{
    /**
     * Dompdf needs a fixed page size (it ignores `size: 80mm auto`), so the
     * height is estimated from the number of printed rows instead.
     */
    public static function size(int $itemRows, int $extraRows = 0): array
    {
        $heightMm = 95 + max(1, $itemRows) * 5.2 + max(0, $extraRows) * 5;
        $heightMm = max(120, min(280, $heightMm));

        $mmToPt = 72 / 25.4;

        return [0, 0, 80 * $mmToPt, $heightMm * $mmToPt];
    }
}
