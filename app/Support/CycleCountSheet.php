<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\Stock;
use App\Models\StockCountSession;
use App\Models\StockLocationAllocation;
use App\Models\WarehouseLocation;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Opens a cycle count and freezes what the sheet expects to find.
 *
 * The snapshot is what makes the count useful: every line is copied when the
 * sheet is printed, so stock moving while the paper is on the shelf is caught
 * at posting instead of silently re-writing the expected quantity.
 */
final class CycleCountSheet
{
    /**
     * @throws RuntimeException when the chosen scope holds no stock lines
     */
    public static function open(
        Branch $branch,
        string $scope,
        ?int $locationId,
        ?string $notes,
        ?int $userId,
    ): StockCountSession {
        $rows = self::snapshot($branch->id, $scope, $locationId);

        if ($rows === []) {
            throw new RuntimeException(
                'Nothing to count: the chosen scope has no stock lines.',
            );
        }

        return DB::transaction(function () use ($branch, $scope, $locationId, $notes, $userId, $rows) {
            $session = StockCountSession::create([
                'branch_id' => $branch->id,
                'scope' => $scope,
                'warehouse_location_id' => $locationId,
                'status' => StockCountSession::STATUS_OPEN,
                'created_by_id' => $userId,
                'notes' => $notes,
            ]);

            $now = now();
            $session->lines()->insert(array_map(
                fn (array $row) => $row + [
                    'stock_count_session_id' => $session->id,
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
                $rows,
            ));

            return $session;
        });
    }

    /**
     * @return list<array{product_id: int, warehouse_location_id: int|null, system_qty: int}>
     */
    public static function snapshot(int $branchId, string $scope, ?int $locationId): array
    {
        if ($scope === StockCountSession::SCOPE_PRODUCT) {
            return Stock::withoutGlobalScopes()
                ->where('branch_id', $branchId)
                ->where('current_stock', '>', 0)
                ->orderBy('product_id')
                ->get(['product_id', 'current_stock'])
                ->map(fn (Stock $stock) => [
                    'product_id' => (int) $stock->product_id,
                    'warehouse_location_id' => null,
                    'system_qty' => \App\Support\Quantity::normalize($stock->current_stock),
                ])
                ->all();
        }

        if ($locationId === null) {
            return [];
        }

        $binIds = $scope === StockCountSession::SCOPE_BIN
            ? [$locationId]
            : self::binIdsUnder($branchId, $locationId);

        if ($binIds === []) {
            return [];
        }

        return StockLocationAllocation::query()
            ->where('branch_id', $branchId)
            ->whereIn('warehouse_location_id', $binIds)
            ->where('quantity', '>', 0)
            ->orderBy('warehouse_location_id')
            ->orderBy('product_id')
            ->get(['warehouse_location_id', 'product_id', 'quantity'])
            ->map(fn (StockLocationAllocation $allocation) => [
                'product_id' => (int) $allocation->product_id,
                'warehouse_location_id' => (int) $allocation->warehouse_location_id,
                'system_qty' => \App\Support\Quantity::normalize($allocation->quantity),
            ])
            ->all();
    }

    /**
     * Every bin below a zone, including floor bins and bins on its racks.
     *
     * @return list<int>
     */
    private static function binIdsUnder(int $branchId, int $zoneId): array
    {
        $binIds = [];
        $queue = [$zoneId];
        $depth = 0;

        while ($queue !== [] && $depth++ < 10) {
            $children = WarehouseLocation::query()
                ->where('branch_id', $branchId)
                ->whereIn('parent_id', $queue)
                ->get(['id', 'kind']);

            $queue = [];

            foreach ($children as $child) {
                if ($child->kind === WarehouseLocation::KIND_BIN) {
                    $binIds[] = (int) $child->id;
                } else {
                    $queue[] = (int) $child->id;
                }
            }
        }

        return $binIds;
    }
}
