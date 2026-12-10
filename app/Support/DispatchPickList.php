<?php

namespace App\Support;

use App\Models\StockLocationAllocation;
use App\Models\StockTransfer;
use App\Models\WarehouseLocation;

/**
 * Builds an outbound pick list from the source branch's bin allocations.
 *
 * The list is guidance and evidence only: it is generated oldest putaway
 * first (the same order BinAllocations reconciles in), and never moves stock.
 * The ledger still leaves the branch when the transfer is sent.
 */
final class DispatchPickList
{
    /**
     * Persist the pick lines for a load and return how many were written.
     */
    public static function generate(StockTransfer $transfer, bool $regenerate = false): int
    {
        $transfer->loadMissing('items');

        if (! $regenerate && $transfer->pickLines()->exists()) {
            return $transfer->pickLines()->count();
        }

        $transfer->pickLines()->delete();

        $rows = [];

        foreach ($transfer->items as $item) {
            $need = Quantity::normalize($item->quantity);

            if (Quantity::isZero($need) || $need < 0) {
                continue;
            }

            $allocations = StockLocationAllocation::query()
                ->where('branch_id', $transfer->source_branch_id)
                ->where('product_id', $item->product_id)
                ->where('quantity', '>', 0)
                ->with('location:id,code,name')
                ->orderBy('created_at')
                ->orderBy('id')
                ->get();

            foreach ($allocations as $allocation) {
                if (Quantity::isZero($need) || $need < 0) {
                    break;
                }

                $take = min($need, Quantity::normalize($allocation->quantity));

                $rows[] = [
                    'stock_transfer_item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'warehouse_location_id' => $allocation->warehouse_location_id,
                    'location_label' => self::label($allocation->location),
                    'quantity' => $take,
                    'picked_quantity' => null,
                ];

                $need = Quantity::normalize($need - $take);
            }

            // Stock that never made it into a bin still has to be picked from
            // somewhere; flag it instead of hiding the shortfall.
            if ($need > 0) {
                $rows[] = [
                    'stock_transfer_item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'warehouse_location_id' => null,
                    'location_label' => 'Unassigned stock',
                    'quantity' => $need,
                    'picked_quantity' => null,
                ];
            }
        }

        foreach ($rows as $row) {
            $transfer->pickLines()->create($row);
        }

        return count($rows);
    }

    public static function label(?WarehouseLocation $location): string
    {
        if (! $location) {
            return 'Unassigned stock';
        }

        return $location->name ? $location->code.' · '.$location->name : $location->code;
    }
}
