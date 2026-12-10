<?php

namespace App\Support;

use App\Models\Product;
use Illuminate\Database\Eloquent\Model;

/**
 * Moves stock for a sold or returned line, honouring item capabilities.
 *
 *  - A service never moves stock.
 *  - A recipe parent (dish, kit, mixed combo) is virtual: it is not stocked,
 *    so selling one deducts each component instead. Dishes may contain other
 *    dishes; the tree is walked recursively and returns add everything back.
 *  - Add-on lines are definitional: a dish does not consume extra cheese
 *    unless the ticket selected it, so they are skipped here.
 *  - A plain good moves its own branch stock.
 *
 * Every write still goes through StockLedger, so history, lots and FEFO stay
 * intact for components exactly as they do for stocked products.
 */
final class SaleStock
{
    public static function sell(
        Product $product,
        int $branchId,
        float $quantity,
        string $parentMovement,
        Model $source,
        ?int $reasonId,
        string $notes,
        ?int $userId = null,
    ): void {
        self::move(
            $product,
            $branchId,
            -1 * $quantity,
            StockLedger::RECIPE_CONSUMPTION,
            $parentMovement,
            $source,
            $reasonId,
            $notes,
            $userId,
            [],
            false,
        );
    }

    public static function restore(
        Product $product,
        int $branchId,
        float $quantity,
        string $parentMovement,
        Model $source,
        ?int $reasonId,
        string $notes,
        ?int $userId = null,
    ): void {
        self::move(
            $product,
            $branchId,
            $quantity,
            StockLedger::RECIPE_RESTORE,
            $parentMovement,
            $source,
            $reasonId,
            $notes,
            $userId,
            [],
            false,
        );
    }

    /**
     * @param  array<int, bool>  $path  cycle guard for nested dishes
     */
    private static function move(
        Product $product,
        int $branchId,
        float $quantity,
        string $bomMovement,
        string $ownMovement,
        Model $source,
        ?int $reasonId,
        string $notes,
        ?int $userId,
        array $path,
        bool $insideBom,
    ): void {
        $id = (int) $product->id;

        if (isset($path[$id])) {
            return;
        }

        if ($product->has_bom) {
            $path[$id] = true;
            $product->loadMissing('components.component');

            foreach ($product->components as $line) {
                if ($line->is_addon) {
                    continue;
                }

                $component = $line->component;

                if (! $component || $component->isService()) {
                    continue;
                }

                self::move(
                    $component,
                    $branchId,
                    $quantity * (float) $line->quantity,
                    $bomMovement,
                    $ownMovement,
                    $source,
                    $reasonId,
                    $notes,
                    $userId,
                    $path,
                    true,
                );
            }

            return;
        }

        if ($product->isService()) {
            return;
        }

        StockLedger::post(
            $id,
            $branchId,
            Quantity::normalize($quantity),
            $insideBom ? $bomMovement : $ownMovement,
            $source,
            $reasonId,
            $notes,
            $userId,
        );
    }
}
