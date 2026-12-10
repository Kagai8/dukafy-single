<?php

namespace App\Support;

use App\Models\Product;

/**
 * Tax classification and arithmetic shared by products, sales and reports.
 *
 * Prices are inclusive by default: the shelf price is what the customer pays,
 * and the tax portion is extracted from it. Nothing here changes a price.
 */
final class Tax
{
    public const CLASS_STANDARD = 'standard';

    public const CLASS_ZERO_RATED = 'zero_rated';

    public const CLASS_EXEMPT = 'exempt';

    public const CLASS_OUT_OF_SCOPE = 'out_of_scope';

    /** @var array<string, array{label: string, rate: float}> */
    public const CLASSES = [
        self::CLASS_STANDARD => ['label' => 'VAT 16%', 'rate' => 0.16],
        self::CLASS_ZERO_RATED => ['label' => 'Zero-rated', 'rate' => 0.0],
        self::CLASS_EXEMPT => ['label' => 'Exempt', 'rate' => 0.0],
        self::CLASS_OUT_OF_SCOPE => ['label' => 'Out of scope', 'rate' => 0.0],
    ];

    /**
     * Select options for forms and settings.
     *
     * @return array<int, array{value: string, label: string, rate: float}>
     */
    public static function options(): array
    {
        $options = [];

        foreach (self::CLASSES as $value => $definition) {
            $options[] = [
                'value' => $value,
                'label' => $definition['label'],
                'rate' => $definition['rate'],
            ];
        }

        return $options;
    }

    /**
     * @return array<int, string>
     */
    public static function classNames(): array
    {
        return array_keys(self::CLASSES);
    }

    public static function isValidClass(?string $class): bool
    {
        return is_string($class) && array_key_exists($class, self::CLASSES);
    }

    /**
     * Snapshot one sale line's tax at the moment it is recorded.
     *
     * The gross is what the customer pays and what gets stored as the line
     * total. With tax tracking off the line carries no class and zero tax, so
     * turning tax on later never rewrites old sales.
     *
     * @param  array{enabled: bool, default_class: string, prices_include_tax: bool}  $settings
     * @return array{tax_class: string|null, tax_rate: float, tax_amount: float, net: float, gross: float}
     */
    public static function lineSnapshot(
        ?Product $product,
        float $unitPrice,
        float $quantity,
        array $settings,
    ): array {
        $quantity = max(0.0, $quantity);
        $gross = max(0.0, round($unitPrice * $quantity, 2));

        if (! ($settings['enabled'] ?? false)) {
            return [
                'tax_class' => null,
                'tax_rate' => 0.0,
                'tax_amount' => 0.0,
                'net' => $gross,
                'gross' => $gross,
            ];
        }

        $computed = self::compute(
            $unitPrice,
            $product?->tax_class,
            $settings['default_class'] ?? self::CLASS_STANDARD,
            (bool) ($settings['prices_include_tax'] ?? true),
            $quantity,
        );

        return [
            'tax_class' => $computed['class'],
            'tax_rate' => $computed['rate'],
            'tax_amount' => $computed['tax'],
            'net' => $computed['net'],
            'gross' => $computed['gross'],
        ];
    }

    /**
     * Resolve a product's class, falling back to the company default.
     */
    public static function resolve(?string $class, string $defaultClass = self::CLASS_STANDARD): string
    {
        if (self::isValidClass($class)) {
            return $class;
        }

        return self::isValidClass($defaultClass) ? $defaultClass : self::CLASS_STANDARD;
    }

    public static function labelFor(string $class): string
    {
        return self::CLASSES[self::resolve($class)]['label'];
    }

    public static function rateFor(string $class): float
    {
        return self::CLASSES[self::resolve($class)]['rate'];
    }

    /**
     * Compute one line's net, tax and gross.
     *
     * Inclusive lines: gross is what the customer pays, tax is extracted.
     * Exclusive lines: net is the shelf price, tax is added.
     * Net + tax always equals gross for inclusive lines; gross = net + tax otherwise.
     *
     * @return array{
     *     class: string,
     *     label: string,
     *     rate: float,
     *     net: float,
     *     tax: float,
     *     gross: float,
     *     inclusive: bool
     * }
     */
    public static function compute(
        float $price,
        ?string $class = null,
        string $defaultClass = self::CLASS_STANDARD,
        bool $inclusive = true,
        float $quantity = 1.0,
        float $discount = 0.0,
    ): array {
        $resolved = self::resolve($class, $defaultClass);
        $rate = self::CLASSES[$resolved]['rate'];
        $quantity = max(0.0, $quantity);
        $discount = max(0.0, $discount);

        $charged = max(0.0, round(($price * $quantity) - $discount, 2));

        if ($inclusive) {
            $net = $rate > 0 ? round($charged / (1 + $rate), 2) : $charged;
            $tax = round($charged - $net, 2);
            $gross = $charged;
        } else {
            $net = $charged;
            $tax = round($net * $rate, 2);
            $gross = round($net + $tax, 2);
        }

        return [
            'class' => $resolved,
            'label' => self::CLASSES[$resolved]['label'],
            'rate' => $rate,
            'net' => $net,
            'tax' => $tax,
            'gross' => $gross,
            'inclusive' => $inclusive,
        ];
    }
}
