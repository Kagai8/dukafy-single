<?php

namespace App\Support;

use App\Models\Delivery;
use App\Models\Invoice;
use App\Models\Sale;
use App\Models\StockLocationAllocation;
use App\Models\WarehouseLocation;

/**
 * Builds customer delivery loads and their bin pick lists.
 *
 * Stock already left the shelves when the invoice was posted or the POS sale
 * completed, so nothing here touches the ledger. Pick lines are guidance and
 * evidence only.
 */
final class DeliveryPlanner
{
    /**
     * @param  array{address?: string|null, contact_name?: string|null, contact_phone?: string|null, scheduled_for?: string|null, notes?: string|null, created_by_id?: int|null}  $meta
     */
    public static function createFromSale(Sale $sale, array $meta = []): Delivery
    {
        $sale->loadMissing('items');

        $delivery = Delivery::create([
            'delivery_number' => self::nextNumber(),
            'customer_id' => $sale->customer_id,
            'sale_id' => $sale->id,
            'status' => Delivery::STATUS_PENDING,
            'delivery_address' => $meta['address'] ?? null,
            'contact_name' => $meta['contact_name'] ?? null,
            'contact_phone' => $meta['contact_phone'] ?? null,
            'scheduled_for' => $meta['scheduled_for'] ?? null,
            'notes' => $meta['notes'] ?? null,
            'created_by_id' => $meta['created_by_id'] ?? null,
        ]);

        foreach ($sale->items as $item) {
            $delivery->lines()->create([
                'product_id' => $item->product_id,
                'product_name' => $item->product_name ?? 'Unknown item',
                'product_sku' => $item->product_sku,
                'quantity' => Quantity::normalize((float) $item->quantity),
            ]);
        }

        return $delivery;
    }

    /**
     * @param  array{address?: string|null, contact_name?: string|null, contact_phone?: string|null, scheduled_for?: string|null, notes?: string|null, created_by_id?: int|null}  $meta
     */
    public static function createFromInvoice(Invoice $invoice, array $meta = []): Delivery
    {
        $invoice->loadMissing('items');

        $delivery = Delivery::create([
            'delivery_number' => self::nextNumber(),
            'customer_id' => $invoice->customer_id,
            'invoice_id' => $invoice->id,
            'status' => Delivery::STATUS_PENDING,
            'delivery_address' => $meta['address'] ?? null,
            'contact_name' => $meta['contact_name'] ?? null,
            'contact_phone' => $meta['contact_phone'] ?? null,
            'scheduled_for' => $meta['scheduled_for'] ?? null,
            'notes' => $meta['notes'] ?? null,
            'created_by_id' => $meta['created_by_id'] ?? null,
        ]);

        foreach ($invoice->items as $item) {
            $delivery->lines()->create([
                'product_id' => $item->product_id,
                'product_name' => $item->product_name ?? 'Unknown item',
                'product_sku' => $item->product_sku,
                'quantity' => Quantity::normalize((float) $item->quantity),
            ]);
        }

        return $delivery;
    }

    /**
     * Persist the bin pick list for a delivery and return how many lines were
     * written. Oldest putaway first, with unassigned stock flagged instead of
     * hidden.
     */
    public static function generatePickList(Delivery $delivery, bool $regenerate = false): int
    {
        $delivery->loadMissing('lines');

        if (! $regenerate && $delivery->pickLines()->exists()) {
            return $delivery->pickLines()->count();
        }

        $delivery->pickLines()->delete();

        $rows = [];

        foreach ($delivery->lines as $line) {
            $need = Quantity::normalize((float) $line->quantity);

            if (Quantity::isZero($need) || $need < 0) {
                continue;
            }

            $allocations = StockLocationAllocation::query()
                ->where('product_id', $line->product_id)
                ->where('quantity', '>', 0)
                ->with('location:id,code,name')
                ->orderBy('created_at')
                ->orderBy('id')
                ->get();

            foreach ($allocations as $allocation) {
                if (Quantity::isZero($need) || $need < 0) {
                    break;
                }

                $take = min($need, Quantity::normalize((float) $allocation->quantity));

                $rows[] = [
                    'delivery_line_id' => $line->id,
                    'product_id' => $line->product_id,
                    'warehouse_location_id' => $allocation->warehouse_location_id,
                    'location_label' => self::label($allocation->location),
                    'quantity' => $take,
                    'picked_quantity' => null,
                ];

                $need = Quantity::normalize($need - $take);
            }

            if ($need > 0) {
                $rows[] = [
                    'delivery_line_id' => $line->id,
                    'product_id' => $line->product_id,
                    'warehouse_location_id' => null,
                    'location_label' => 'Unassigned stock',
                    'quantity' => $need,
                    'picked_quantity' => null,
                ];
            }
        }

        foreach ($rows as $row) {
            $delivery->pickLines()->create($row);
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

    private static function nextNumber(): string
    {
        $next = (int) Delivery::query()->max('id') + 1;

        return 'DLV-'.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }
}
