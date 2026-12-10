<?php

namespace App\Support;

use App\Models\Product;

/**
 * Turns a product into the cost of one sold unit.
 *
 * This snapshot is written onto every sale line (SaleItem.unit_cost). Every
 * report and profit query reads `COALESCE(sale_items.unit_cost,
 * products.buying_price)`, so as long as the correct number is captured here
 * the finance figures stay right without touching a single report.
 *
 *  - goods             -> buying price
 *  - service           -> service cost (labour/internal cost)
 *  - service + BOM     -> goods consumed plus the service cost
 *  - recipe (has_bom)  -> sum of component cost * recipe quantity
 *
 * Dishes may contain other dishes; the walk is recursive and guarded against
 * cycles. Add-on lines are priced on their own and never inflate the base
 * plate cost.
 */
final class ProductCosting
{
    public static function unitCost(Product $product, array $path = []): float
    {
        $id = (int) $product->id;

        if (isset($path[$id])) {
            return 0.0;
        }

        $path[$id] = true;

        if ($product->has_bom) {
            $product->loadMissing('components.component');

            $cost = 0.0;

            foreach ($product->components as $line) {
                if ($line->is_addon) {
                    continue;
                }

                $component = $line->component;

                if (! $component) {
                    continue;
                }

                $unit = $component->has_bom
                    ? self::unitCost($component, $path)
                    : ($component->isService()
                        ? (float) ($component->service_cost ?? 0)
                        : (float) ($component->buying_price ?? 0));

                $cost += (float) $line->quantity * $unit;
            }

            // A service keeps its labour/internal cost on top of the goods it
            // consumes; a dish's plate cost is the materials alone.
            if ($product->isService()) {
                $cost += (float) ($product->service_cost ?? 0);
            }

            return round($cost, 2);
        }

        if ($product->isService()) {
            return round((float) ($product->service_cost ?? 0), 2);
        }

        return round((float) ($product->buying_price ?? 0), 2);
    }

    /**
     * Flatten a dish into the stock-keeping goods it consumes per one unit,
     * combining quantities down the tree. Services and add-ons are excluded.
     *
     * @return array<int, float> product id => base units consumed
     */
    public static function explode(Product $product, array $path = []): array
    {
        $id = (int) $product->id;

        if (isset($path[$id])) {
            return [];
        }

        $path[$id] = true;
        $usage = [];

        if (! $product->has_bom) {
            return $product->isService() ? [] : [$id => 1.0];
        }

        $product->loadMissing('components.component');

        foreach ($product->components as $line) {
            if ($line->is_addon) {
                continue;
            }

            $component = $line->component;

            if (! $component || $component->isService()) {
                continue;
            }

            $lineQty = (float) $line->quantity;

            if ($component->has_bom) {
                foreach (self::explode($component, $path) as $leafId => $leafQty) {
                    $usage[$leafId] = ($usage[$leafId] ?? 0.0) + $leafQty * $lineQty;
                }

                continue;
            }

            $usage[(int) $component->id] = ($usage[(int) $component->id] ?? 0.0) + $lineQty;
        }

        return $usage;
    }

    /**
     * Cost of a selected add-on line for one parent unit.
     */
    public static function addonCost(Product $addon): float
    {
        return self::unitCost($addon);
    }
}
