<?php

namespace App\Support;

use App\Models\Discount;
use App\Models\Product;
use Illuminate\Validation\ValidationException;

/**
 * Resolves which approved offer (if any) applies to a product right now and
 * enforces the retail tier contract at checkout. Wholesale, special and manual
 * prices always bypass offers.
 */
final class OfferPricing
{
    /** @var array<int, Discount>|null */
    private static ?array $cache = null;

    /**
     * Active offer per product id, keyed by product id.
     *
     * @param  array<int, int>|null  $productIds  null loads every live offer
     * @return array<int, Discount>
     */
    public static function activeOffers(?array $productIds = null): array
    {
        Discount::expireStale();

        if (self::$cache === null) {
            self::$cache = [];
            foreach (Discount::query()->live()->with('products:id')->get() as $discount) {
                foreach ($discount->products as $product) {
                    self::$cache[(int) $product->id] = $discount;
                }
            }
        }

        if ($productIds === null) {
            return self::$cache;
        }

        return array_intersect_key(self::$cache, array_flip(array_map('intval', $productIds)));
    }

    public static function activeOffer(int $productId): ?Discount
    {
        return self::activeOffers([$productId])[$productId] ?? null;
    }

    public static function flushCache(): void
    {
        self::$cache = null;
    }

    /**
     * Resolve the unit price and category a sale line may be recorded at.
     *
     * @return array{unit_price: float, price_category: string, discount_id: int|null, discount_amount: float}
     *
     * @throws ValidationException when the submitted price does not match the
     *                             configured tier (protects against stale carts).
     */
    public static function resolveLine(Product $product, ?string $category, float $submittedPrice): array
    {
        $category = $category ?: 'retail';

        if ($category === 'manual') {
            return [
                'unit_price' => round($submittedPrice, 2),
                'price_category' => 'manual',
                'discount_id' => null,
                'discount_amount' => 0.0,
            ];
        }

        $offer = in_array($category, ['retail', 'offer'], true)
            ? self::activeOffer((int) $product->id)
            : null;

        if ($offer) {
            $price = $offer->unitPriceFor((float) $product->retail_price);
            self::assertPrice($product, $price, $submittedPrice);

            return [
                'unit_price' => $price,
                'price_category' => 'offer',
                'discount_id' => $offer->id,
                'discount_amount' => $offer->savingsFor((float) $product->retail_price),
            ];
        }

        $price = match ($category) {
            'retail', 'offer' => (float) $product->retail_price,
            'wholesale' => (float) ($product->wholesale_price ?? 0),
            'special' => (float) ($product->special_price ?? 0),
            default => throw ValidationException::withMessages([
                'items' => "Unsupported price tier \"{$category}\" for {$product->name}.",
            ]),
        };

        if (in_array($category, ['wholesale', 'special'], true) && $price <= 0) {
            throw ValidationException::withMessages([
                'items' => "{$product->name} has no {$category} price configured.",
            ]);
        }

        $resolvedCategory = in_array($category, ['retail', 'offer'], true) ? 'retail' : $category;
        self::assertPrice($product, $price, $submittedPrice);

        return [
            'unit_price' => round($price, 2),
            'price_category' => $resolvedCategory,
            'discount_id' => null,
            'discount_amount' => 0.0,
        ];
    }

    private static function assertPrice(Product $product, float $expected, float $submitted): void
    {
        if (abs($expected - $submitted) > 0.02) {
            throw ValidationException::withMessages([
                'items' => "The price for {$product->name} changed. Refresh the page and try again.",
            ]);
        }
    }
}
