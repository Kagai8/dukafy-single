<?php

namespace App\Support;

/**
 * Minimal Code128-B encoder that emits an SVG string. Used where client-side
 * JsBarcode cannot run (PDF documents rendered by DomPDF).
 */
final class Code128
{
    /** Module width patterns for symbols 0-106 (106 is the stop pattern). */
    private const PATTERNS = [
        '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
        '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
        '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
        '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
        '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
        '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
        '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
        '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
        '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
        '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
        '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
    ];

    private const START_B = 104;

    private const STOP = 106;

    public static function svg(string $value, int $height = 36, float $moduleWidth = 1.2): ?string
    {
        $patterns = self::patterns($value);

        if ($patterns === null) {
            return null;
        }

        $quiet = 10 * $moduleWidth;
        $x = $quiet;
        $bars = '';

        foreach ($patterns as $pattern) {
            $isBar = true;
            foreach (str_split($pattern) as $modules) {
                $width = ((int) $modules) * $moduleWidth;

                if ($isBar) {
                    $bars .= sprintf(
                        '<rect x="%.2f" y="0" width="%.2f" height="%d" fill="#111827"/>',
                        $x,
                        $width,
                        $height
                    );
                }

                $x += $width;
                $isBar = ! $isBar;
            }
        }

        $width = round($x + $quiet, 2);

        return '<svg xmlns="http://www.w3.org/2000/svg" width="'.$width.'" height="'.$height
            .'" viewBox="0 0 '.$width.' '.$height.'">'.$bars.'</svg>';
    }

    /**
     * Raster fallback for DomPDF, which cannot decode SVG without php-svg-lib.
     */
    public static function png(string $value, int $modulePixels = 4, int $height = 96): ?string
    {
        if (! function_exists('imagecreatetruecolor')) {
            return null;
        }

        $patterns = self::patterns($value);

        if ($patterns === null) {
            return null;
        }

        $quiet = 10 * $modulePixels;
        $width = $quiet * 2;

        foreach ($patterns as $pattern) {
            foreach (str_split($pattern) as $modules) {
                $width += ((int) $modules) * $modulePixels;
            }
        }

        $image = imagecreatetruecolor($width, $height);

        if ($image === false) {
            return null;
        }

        $white = imagecolorallocate($image, 255, 255, 255);
        $black = imagecolorallocate($image, 17, 24, 39);
        imagefilledrectangle($image, 0, 0, $width - 1, $height - 1, $white);

        $x = $quiet;

        foreach ($patterns as $pattern) {
            $isBar = true;
            foreach (str_split($pattern) as $modules) {
                $barWidth = ((int) $modules) * $modulePixels;

                if ($isBar) {
                    imagefilledrectangle($image, $x, 0, $x + $barWidth - 1, $height - 1, $black);
                }

                $x += $barWidth;
                $isBar = ! $isBar;
            }
        }

        ob_start();
        imagepng($image);
        $bytes = (string) ob_get_clean();
        imagedestroy($image);

        return 'data:image/png;base64,'.base64_encode($bytes);
    }

    /**
     * Encode the value plus checksum and stop into Code128-B module patterns.
     *
     * @return array<int, string>|null
     */
    private static function patterns(string $value): ?array
    {
        $value = trim($value);

        if ($value === '' || strlen($value) > 80) {
            return null;
        }

        $codes = [self::START_B];

        foreach (str_split($value) as $char) {
            $ordinal = ord($char);

            if ($ordinal < 32 || $ordinal > 126) {
                return null;
            }

            $codes[] = $ordinal - 32;
        }

        $checksum = $codes[0];
        for ($i = 1, $count = count($codes); $i < $count; $i++) {
            $checksum += $codes[$i] * $i;
        }

        $codes[] = $checksum % 103;
        $codes[] = self::STOP;

        return array_map(fn (int $code) => self::PATTERNS[$code], $codes);
    }
}
