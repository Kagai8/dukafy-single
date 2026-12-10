<?php

namespace App\Support;

use App\Models\AdjustmentReason;
use App\Models\Stock;
use App\Models\StockCountLine;
use App\Models\StockCountSession;
use App\Models\StockLocationAllocation;
use App\Models\WarehouseLocation;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Writes an open count back to the books.
 *
 * The sheet snapshot is evidence, not the correction base: the poster may be
 * working hours after the count, so each line is reconciled against what the
 * branch holds right now. Lines the sheet expected to differ (stock moved
 * during the count) are still posted from today's quantity, which keeps the
 * ledger and bin allocations consistent.
 */
final class CycleCountPost
{
    /**
     * @return int number of ledger movements written
     *
     * @throws RuntimeException when the sheet is not open, has no lines or has blank lines
     */
    public static function post(StockCountSession $session, int $userId): int
    {
        return DB::transaction(function () use ($session, $userId) {
            $locked = StockCountSession::withoutGlobalScopes()
                ->lockForUpdate()
                ->findOrFail($session->id);

            if ($locked->status !== StockCountSession::STATUS_OPEN) {
                throw new RuntimeException('This count is no longer open.');
            }

            $lines = StockCountLine::query()
                ->where('stock_count_session_id', $locked->id)
                ->with('product:id,name')
                ->orderBy('id')
                ->get();

            if ($lines->isEmpty()) {
                throw new RuntimeException('This sheet has no lines to post.');
            }

            $blank = $lines->whereNull('counted_qty')->count();

            if ($blank > 0) {
                throw new RuntimeException(
                    'Count every line before posting — '.$blank
                    .' line'.($blank === 1 ? ' is' : 's are').' still blank.',
                );
            }

            $selfCounted = $lines->filter(function (StockCountLine $line) use ($locked, $userId) {
                if ((int) $line->counted_by_id !== $userId) {
                    return false;
                }

                $current = $line->warehouse_location_id === null
                    ? self::currentStock((int) $locked->branch_id, (int) $line->product_id)
                    : self::currentAllocation($locked, $line);

                return ! Quantity::isZero(Quantity::normalize($line->counted_qty) - $current);
            });

            if ($selfCounted->isNotEmpty()) {
                $names = $selfCounted->map(fn (StockCountLine $line) => $line->product?->name ?? 'a product')->take(3)->implode(', ');

                throw new RuntimeException(
                    'A different user must post this sheet — you counted a variance on '.$names
                    .'. Ask a colleague with posting rights to review and post it.',
                );
            }

            $reasonId = AdjustmentReason::query()
                ->where('slug', 'cycle-count')
                ->value('id');

            $locations = WarehouseLocation::query()
                ->where('branch_id', $locked->branch_id)
                ->whereIn('id', $lines->pluck('warehouse_location_id')->filter()->unique()->values())
                ->get()
                ->keyBy('id');

            $moves = 0;

            foreach ($lines as $line) {
                $counted = Quantity::normalize($line->counted_qty);

                $current = $line->warehouse_location_id === null
                    ? self::currentStock((int) $locked->branch_id, (int) $line->product_id)
                    : self::currentAllocation($locked, $line);

                $delta = Quantity::normalize($counted - $current);

                if ($line->warehouse_location_id !== null) {
                    self::placeInBin($locked, $line, $counted);
                }

                if (Quantity::isZero($delta)) {
                    continue;
                }

                $where = $line->warehouse_location_id === null
                    ? 'whole branch'
                    : ($locations->get($line->warehouse_location_id)?->path() ?? 'bin');

                StockLedger::post(
                    (int) $line->product_id,
                    (int) $locked->branch_id,
                    $delta,
                    StockLedger::CYCLE_COUNT,
                    $locked,
                    $reasonId ? (int) $reasonId : null,
                    "Count {$locked->reference} · {$where}",
                    $userId,
                );

                $moves++;
            }

            $locked->update([
                'status' => StockCountSession::STATUS_POSTED,
                'posted_by_id' => $userId,
                'posted_at' => now(),
            ]);

            return $moves;
        });
    }

    private static function currentStock(int $branchId, int $productId): float
    {
        return Quantity::normalize(Stock::withoutGlobalScopes()
            ->where('branch_id', $branchId)
            ->where('product_id', $productId)
            ->lockForUpdate()
            ->value('current_stock') ?? 0);
    }

    private static function currentAllocation(StockCountSession $session, StockCountLine $line): float
    {
        return Quantity::normalize(StockLocationAllocation::query()
            ->where('branch_id', $session->branch_id)
            ->where('warehouse_location_id', $line->warehouse_location_id)
            ->where('product_id', $line->product_id)
            ->lockForUpdate()
            ->value('quantity') ?? 0);
    }

    /**
     * The bin now physically holds exactly what was counted.
     */
    private static function placeInBin(StockCountSession $session, StockCountLine $line, float $counted): void
    {
        $allocation = StockLocationAllocation::query()
            ->where('branch_id', $session->branch_id)
            ->where('warehouse_location_id', $line->warehouse_location_id)
            ->where('product_id', $line->product_id)
            ->lockForUpdate()
            ->first();

        if (Quantity::isZero($counted)) {
            $allocation?->delete();

            return;
        }

        if ($allocation) {
            $allocation->update(['quantity' => $counted]);

            return;
        }

        StockLocationAllocation::create([
            'branch_id' => $session->branch_id,
            'warehouse_location_id' => $line->warehouse_location_id,
            'product_id' => $line->product_id,
            'quantity' => $counted,
        ]);
    }
}
