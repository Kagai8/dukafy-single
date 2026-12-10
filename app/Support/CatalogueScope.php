<?php

namespace App\Support;

use App\Models\CompanySetting;
use App\Models\Product;
use Illuminate\Validation\ValidationException;

/**
 * The catalogue policy every sales surface shares: which product types the
 * current company settings allow, and which individual rows may be sold.
 * Screens that read the products table must use this so switching services
 * or recipes off cannot leave a hidden-but-still-sellable item behind.
 */
final class CatalogueScope
{
    /**
     * @return array<int, string>
     */
    public static function sellableTypes(): array
    {
        return array_values(array_filter([
            CompanySetting::moduleOn(CompanySetting::MODULE_PRODUCTS) ? Product::TYPE_GOODS : null,
            CompanySetting::moduleOn(CompanySetting::MODULE_SERVICES) ? Product::TYPE_SERVICE : null,
            CompanySetting::moduleOn(CompanySetting::MODULE_RECIPES) ? Product::TYPE_RECIPE : null,
        ]));
    }

    public static function typeOf(Product $product): string
    {
        return $product->isService()
            ? Product::TYPE_SERVICE
            : ($product->isRecipe() ? Product::TYPE_RECIPE : Product::TYPE_GOODS);
    }

    public static function isSellable(?Product $product): bool
    {
        return $product !== null
            && $product->is_active
            && ! $product->is_ingredient
            && in_array(self::typeOf($product), self::sellableTypes(), true);
    }

    public static function assertSellable(?Product $product, string $field): void
    {
        if (! $product || ! $product->is_active || $product->is_ingredient) {
            throw ValidationException::withMessages([
                $field => 'That item is not available for sale.',
            ]);
        }

        if (! in_array(self::typeOf($product), self::sellableTypes(), true)) {
            throw ValidationException::withMessages([
                $field => 'That catalogue module is switched off.',
            ]);
        }
    }
}
