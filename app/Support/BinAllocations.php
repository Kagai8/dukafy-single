<?php

namespace App\Support;

use App\Models\Stock;
use App\Models\StockLocationAllocation;

/**
 * Bin allocations sit underneath the branch stock total. Putaway may only use
 * the unassigned remainder, and when stock leaves a branch (sales, transfers,
 * adjustments) allocations are trimmed so they never claim more than exists.
 */
final class BinAllocations
{
    public static function allocated(int $branchId, int $productId): float
    {
        return Quantity::normalize(StockLocationAllocation::query()
            ->where('branch_id', $branchId)
            ->where('product_id', $productId)
            ->sum('quantity'));
    }

    public static function unassigned(int $branchId, int $productId): float
    {
        $onHand = Quantity::normalize(Stock::withoutGlobalScopes()
            ->where('branch_id', $branchId)
            ->where('product_id', $productId)
            ->value('current_stock') ?? 0);

        return max(0, Quantity::normalize($onHand - self::allocated($branchId, $productId)));
    }

    /**
     * Trim the oldest putaway records when stock has dropped below what the
     * bins hold, so allocations stay consistent with live stock.
     */
    public static function reconcile(Stock $stock): void
    {
        $excess = Quantity::normalize(self::allocated((int) $stock->branch_id, (int) $stock->product_id) - Quantity::normalize($stock->current_stock));

        if ($excess <= 0) {
            return;
        }

        $allocations = StockLocationAllocation::query()
            ->where('branch_id', $stock->branch_id)
            ->where('product_id', $stock->product_id)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        foreach ($allocations as $allocation) {
            if ($excess <= 0) {
                break;
            }

            $take = min($excess, Quantity::normalize($allocation->quantity));
            $remaining = Quantity::normalize(Quantity::normalize($allocation->quantity) - $take);

            if (Quantity::isZero($remaining) || $remaining < 0) {
                $allocation->delete();
            } else {
                $allocation->update(['quantity' => $remaining]);
            }

            $excess = Quantity::normalize($excess - $take);
        }
    }
}
