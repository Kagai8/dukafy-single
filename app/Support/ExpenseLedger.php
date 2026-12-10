<?php

namespace App\Support;

use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\PurchaseOrder;
use App\Models\Scopes\BranchScope;
use App\Models\StockTransfer;
use App\Models\VehicleFuelEntry;

/**
 * Posts spend recorded elsewhere in the system into the expense register.
 * Every auto row is linked to its source, so edits and deletions stay in sync.
 */
class ExpenseLedger
{
    public const CATEGORY_SLUG = 'fuel-transport';

    public static function category(): ExpenseCategory
    {
        return ExpenseCategory::firstOrCreate(
            ['slug' => self::CATEGORY_SLUG],
            ['name' => 'Fuel & Transport'],
        );
    }

    public static function syncFuelEntry(VehicleFuelEntry $entry): void
    {
        $entry->loadMissing(['vehicle', 'user']);
        $vehicle = $entry->vehicle;

        // Company-wide vehicles have no branch; the register is branch-scoped,
        // so the spend is filed under the branch of whoever logged it.
        $branchId = $vehicle?->branch_id ?? $entry->user?->branch_id;

        if (! $vehicle || ! $branchId) {
            self::forget('fuel_entry', (int) $entry->id);

            return;
        }

        $isChange = $entry->entry_type === VehicleFuelEntry::TYPE_CHANGE;
        $amount = round((float) $entry->amount, 2) * ($isChange ? -1 : 1);

        if (abs($amount) < 0.01) {
            self::forget('fuel_entry', (int) $entry->id);

            return;
        }

        $details = collect([
            VehicleFuelEntry::labelFor($entry->entry_type),
            $entry->litres !== null ? rtrim(rtrim(number_format((float) $entry->litres, 2), '0'), '.').' L' : null,
            $entry->odometer !== null ? 'odo '.number_format((int) $entry->odometer) : null,
            $entry->notes,
        ])->filter()->implode(' · ');

        self::record('fuel_entry', (int) $entry->id, [
            'branch_id' => $branchId,
            'expense_category_id' => self::category()->id,
            'user_id' => $entry->user_id,
            'expense_date' => $entry->entry_date,
            'payee' => 'Fuel — '.($vehicle->plate_number ?: $vehicle->name),
            'payment_method' => $isChange ? 'cash' : ($entry->paid_via ?: 'other'),
            'payment_reference' => $entry->receipt_number,
            'amount' => $amount,
            'notes' => $details,
        ]);
    }

    public static function syncPurchaseOrder(PurchaseOrder $order): void
    {
        $cost = $order->delivery_cost === null ? null : round((float) $order->delivery_cost, 2);

        if ($cost === null || $cost <= 0) {
            self::forget('purchase_order', (int) $order->id);

            return;
        }

        $order->loadMissing('supplier');

        self::record('purchase_order', (int) $order->id, [
            'branch_id' => $order->branch_id,
            'expense_category_id' => self::category()->id,
            'user_id' => $order->user_id,
            'expense_date' => $order->received_at ?? $order->order_date ?? $order->created_at,
            'payee' => $order->supplier?->name ?? 'Supplier',
            'payment_method' => 'other',
            'payment_reference' => $order->po_number,
            'amount' => $cost,
            'notes' => 'Delivery charge · '.$order->po_number.($order->delivery_cost_paid ? ' · paid' : ' · unpaid'),
        ]);
    }

    public static function syncStockTransfer(StockTransfer $transfer): void
    {
        $cost = $transfer->delivery_cost === null ? null : round((float) $transfer->delivery_cost, 2);

        if ($transfer->delivery_type !== 'external' || $cost === null || $cost <= 0) {
            self::forget('stock_transfer', (int) $transfer->id);

            return;
        }

        self::record('stock_transfer', (int) $transfer->id, [
            'branch_id' => $transfer->source_branch_id,
            'expense_category_id' => self::category()->id,
            'user_id' => $transfer->user_id,
            'expense_date' => $transfer->delivery_time ?? $transfer->transfer_date ?? $transfer->created_at,
            'payee' => $transfer->carrier_name ?: 'Carrier',
            'payment_method' => 'other',
            'payment_reference' => $transfer->reference,
            'amount' => $cost,
            'notes' => 'Carrier delivery · '.$transfer->reference.($transfer->delivery_cost_paid ? ' · paid' : ' · unpaid'),
        ]);
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    public static function record(string $sourceType, int $sourceId, array $attributes): Expense
    {
        $expense = Expense::withoutGlobalScope(BranchScope::class)
            ->withTrashed()
            ->firstOrNew(['source_type' => $sourceType, 'source_id' => $sourceId]);

        $expense->fill($attributes);
        $expense->deleted_at = null;
        $expense->save();

        return $expense;
    }

    public static function forget(string $sourceType, int $sourceId): void
    {
        Expense::withoutGlobalScope(BranchScope::class)
            ->withTrashed()
            ->where('source_type', $sourceType)
            ->where('source_id', $sourceId)
            ->get()
            ->each(fn (Expense $expense) => $expense->trashed() ?: $expense->delete());
    }
}
