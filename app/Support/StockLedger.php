<?php

namespace App\Support;

use App\Models\Product;
use App\Models\Stock;
use App\Models\StockAdjustment;
use App\Models\StockLot;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Single entry point for every change to stocks.current_stock.
 *
 * Each call locks the branch/product row, writes one stock_adjustments ledger
 * row and saves the stock model inside the same transaction. Saving the model
 * (rather than a raw increment) keeps the bin-allocation reconcile hook live,
 * so putaway can never exceed the new total.
 */
final class StockLedger
{
    public const SALE = 'sale';

    public const SALE_VOID = 'sale_void';

    public const REFUND = 'refund';

    public const POS_SALE = 'pos_sale';

    public const POS_RESUME = 'pos_resume';

    public const TRANSFER_OUT = 'transfer_out';

    public const TRANSFER_IN = 'transfer_in';

    public const PURCHASE_RECEIPT = 'purchase_receipt';

    public const DIRECT_GOODS_IN = 'direct_goods_in';

    public const OPENING_STOCK = 'opening_stock';

    public const ADJUSTMENT = 'adjustment';

    public const ADJUSTMENT_REQUEST = 'adjustment_request';

    public const RELOCATION = 'relocation';

    public const CYCLE_COUNT = 'cycle_count';

    public const CUSTOMER_RETURN = 'customer_return';

    public const CUSTOMER_RETURN_CANCELLED = 'customer_return_cancelled';

    public const SUPPLIER_RETURN = 'supplier_return';

    public const SUPPLIER_RETURN_CANCELLED = 'supplier_return_cancelled';

    public const RECIPE_CONSUMPTION = 'recipe_consumption';

    public const RECIPE_RESTORE = 'recipe_restore';

    public const WARRANTY_REPLACEMENT = 'warranty_replacement';

    private const LABELS = [
        self::SALE => 'Sale',
        self::SALE_VOID => 'Sale voided',
        self::REFUND => 'Refund',
        self::POS_SALE => 'POS sale',
        self::POS_RESUME => 'POS sale resumed',
        self::TRANSFER_OUT => 'Transfer out',
        self::TRANSFER_IN => 'Transfer in',
        self::PURCHASE_RECEIPT => 'Purchase receipt',
        self::DIRECT_GOODS_IN => 'Goods in',
        self::OPENING_STOCK => 'Opening stock',
        self::ADJUSTMENT => 'Adjustment',
        self::ADJUSTMENT_REQUEST => 'Approved adjustment',
        self::RELOCATION => 'Bin movement',
        self::CYCLE_COUNT => 'Cycle count',
        self::CUSTOMER_RETURN => 'Customer return',
        self::CUSTOMER_RETURN_CANCELLED => 'Customer return cancelled',
        self::SUPPLIER_RETURN => 'Return to supplier',
        self::SUPPLIER_RETURN_CANCELLED => 'Supplier return cancelled',
        self::RECIPE_CONSUMPTION => 'Recipe consumption',
        self::RECIPE_RESTORE => 'Recipe restored',
        self::WARRANTY_REPLACEMENT => 'Warranty replacement',
    ];

    // -1 removes stock, +1 adds it, 0 may go either way.
    private const DIRECTION = [
        self::SALE => -1,
        self::SALE_VOID => 1,
        self::REFUND => 1,
        self::POS_SALE => -1,
        self::POS_RESUME => 1,
        self::TRANSFER_OUT => -1,
        self::TRANSFER_IN => 1,
        self::PURCHASE_RECEIPT => 1,
        self::DIRECT_GOODS_IN => 1,
        self::OPENING_STOCK => 1,
        self::ADJUSTMENT => 0,
        self::ADJUSTMENT_REQUEST => 0,
        self::RELOCATION => 0,
        self::CYCLE_COUNT => 0,
        self::CUSTOMER_RETURN => 1,
        self::CUSTOMER_RETURN_CANCELLED => -1,
        self::SUPPLIER_RETURN => -1,
        self::SUPPLIER_RETURN_CANCELLED => 1,
        self::RECIPE_CONSUMPTION => -1,
        self::RECIPE_RESTORE => 1,
        self::WARRANTY_REPLACEMENT => -1,
    ];

    public static function label(?string $movement): string
    {
        return self::LABELS[$movement] ?? 'Adjustment';
    }

    /**
     * @return array<string, string>
     */
    public static function labels(): array
    {
        return self::LABELS;
    }

    /**
     * Post a signed stock change (-5 removes five units, +5 adds five).
     *
     * @param  Model|null  $source  Invoice, PosSale, StockTransfer, PurchaseOrder, NewStockEntry or StockAdjustmentRequest
     *
     * @throws RuntimeException when the change would push stock below zero
     */
    public static function post(
        int $productId,
        int $branchId,
        float $delta,
        string $movement,
        ?Model $source = null,
        ?int $adjustmentReasonId = null,
        ?string $notes = null,
        ?int $userId = null,
        ?int $relatedTransferId = null,
        ?string $batchNo = null,
        ?string $expiryDate = null,
    ): Stock {
        self::assertMovement($movement, $delta);

        $delta = Quantity::normalize($delta);

        if (Quantity::isZero($delta)) {
            return self::stockRow($productId, $branchId);
        }

        return DB::transaction(function () use ($productId, $branchId, $delta, $movement, $source, $adjustmentReasonId, $notes, $userId, $relatedTransferId, $batchNo, $expiryDate) {
            $stock = Stock::withoutGlobalScopes()
                ->where('branch_id', $branchId)
                ->where('product_id', $productId)
                ->lockForUpdate()
                ->first();

            if (! $stock) {
                $stock = Stock::create([
                    'branch_id' => $branchId,
                    'product_id' => $productId,
                    'current_stock' => 0,
                ]);
            }

            $oldStock = Quantity::normalize($stock->current_stock);
            $newStock = Quantity::normalize($oldStock + $delta);

            if ($newStock < 0) {
                $productName = Product::withoutGlobalScopes()->whereKey($productId)->value('name')
                    ?? "Product #{$productId}";

                throw new RuntimeException(sprintf(
                    'Insufficient stock for %s: %s on hand, %s requested.',
                    $productName,
                    Quantity::format($oldStock),
                    Quantity::format(abs($delta)),
                ));
            }

            StockAdjustment::create([
                'product_id' => $productId,
                'branch_id' => $branchId,
                'user_id' => $userId ?? Auth::id(),
                'type' => $delta > 0 ? 'in' : 'out',
                'movement_type' => $movement,
                'source_type' => $source === null ? null : $source::class,
                'source_id' => $source?->getKey(),
                'quantity' => abs($delta),
                'old_stock' => $oldStock,
                'new_stock' => $newStock,
                'adjustment_reason_id' => $adjustmentReasonId,
                'notes' => $notes,
                'related_transfer_id' => $relatedTransferId,
            ]);

            $stock->current_stock = $newStock;
            $stock->save();

            if ($delta > 0) {
                self::openLot($productId, $branchId, $delta, $movement, $source, $batchNo, $expiryDate);
            } else {
                self::consumeLots($productId, $branchId, abs($delta));
            }

            return $stock;
        });
    }

    private static function openLot(int $productId, int $branchId, float $quantity, string $movement, ?Model $source, ?string $batchNo = null, ?string $expiryDate = null): void
    {
        StockLot::withoutGlobalScopes()->create([
            'product_id' => $productId,
            'branch_id' => $branchId,
            'received_at' => now(),
            'quantity_received' => $quantity,
            'quantity_remaining' => $quantity,
            'movement_type' => $movement,
            'source_type' => $source === null ? null : $source::class,
            'source_id' => $source?->getKey(),
            'batch_no' => $batchNo,
            'expiry_date' => $expiryDate,
        ]);
    }

    /**
     * FEFO: consume the soonest expiry first, then oldest received. Lots with
     * no expiry date fall back to plain FIFO. Created and drained inside the
     * same transaction as the stock row, so they stay in step.
     */
    private static function consumeLots(int $productId, int $branchId, float $quantity): void
    {
        $remaining = $quantity;

        $lots = StockLot::withoutGlobalScopes()
            ->where('branch_id', $branchId)
            ->where('product_id', $productId)
            ->where('quantity_remaining', '>', 0)
            ->orderByRaw('expiry_date IS NULL')
            ->orderBy('expiry_date')
            ->orderBy('received_at')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($lots as $lot) {
            if (Quantity::isZero($remaining) || $remaining < 0) {
                break;
            }

            $take = min($remaining, Quantity::normalize($lot->quantity_remaining));
            $lot->quantity_remaining = Quantity::normalize(Quantity::normalize($lot->quantity_remaining) - $take);
            $remaining = Quantity::normalize($remaining - $take);

            if (Quantity::isZero($lot->quantity_remaining)) {
                $lot->delete();
            } else {
                $lot->save();
            }
        }
    }

    /**
     * Record an in-store placement change (unassigned ↔ bin or bin → bin).
     *
     * The branch stock does not move, so the row keeps old_stock and new_stock
     * identical and carries the trail in the notes. This keeps bin movements on
     * the same timeline as everything else in the History tab.
     *
     * @param  'in'|'out'  $type  Which side of the shelf the units came to rest on.
     */
    public static function recordPlacement(
        int $productId,
        int $branchId,
        string $type,
        string $notes,
        ?int $userId = null,
    ): void {
        $stock = self::stockRow($productId, $branchId);
        $current = Quantity::normalize($stock->current_stock);

        StockAdjustment::create([
            'product_id' => $productId,
            'branch_id' => $branchId,
            'user_id' => $userId ?? Auth::id(),
            'type' => $type === 'out' ? 'out' : 'in',
            'movement_type' => self::RELOCATION,
            'quantity' => 0,
            'old_stock' => $current,
            'new_stock' => $current,
            'notes' => $notes,
        ]);
    }

    private static function stockRow(int $productId, int $branchId): Stock
    {
        return Stock::withoutGlobalScopes()->firstOrCreate(
            ['branch_id' => $branchId, 'product_id' => $productId],
            ['current_stock' => 0],
        );
    }

    private static function assertMovement(string $movement, float $delta): void
    {
        if (! array_key_exists($movement, self::LABELS)) {
            throw new RuntimeException("Unknown stock movement type [{$movement}].");
        }

        if ($movement === self::ADJUSTMENT) {
            return;
        }

        $direction = self::DIRECTION[$movement];

        if (($direction > 0 && $delta < 0) || ($direction < 0 && $delta > 0)) {
            throw new RuntimeException(sprintf(
                'Movement [%s] must %s stock.',
                $movement,
                $direction > 0 ? 'increase' : 'decrease',
            ));
        }
    }
}
