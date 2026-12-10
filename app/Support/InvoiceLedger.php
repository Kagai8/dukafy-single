<?php

namespace App\Support;

use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use Illuminate\Support\Facades\Auth;

/**
 * Keeps the sales ledger in step with an invoice, whichever route the money
 * arrived through (invoice payment, debt repayment, ...).
 */
final class InvoiceLedger
{
    public static function sync(Invoice $invoice, float $paidAmount, string $status): Sale
    {
        $sale = Sale::query()
            ->where('source_id', $invoice->id)
            ->where('source_type', Invoice::class)
            ->lockForUpdate()
            ->first();

        if ($sale) {
            $sale->update([
                'paid_amount' => $paidAmount,
                'payment_status' => $status,
            ]);

            return $sale;
        }

        $sale = Sale::create([
            'branch_id' => $invoice->branch_id,
            'user_id' => Auth::id() ?? $invoice->user_id,
            'customer_id' => $invoice->customer_id,
            'source_id' => $invoice->id,
            'source_type' => Invoice::class,
            'reference_no' => $invoice->invoice_number,
            'total_amount' => $invoice->total_amount,
            'paid_amount' => $paidAmount,
            'tax_amount' => $invoice->tax_amount,
            'payment_status' => $status,
            'status' => 'completed',
        ]);

        $invoice->loadMissing('items');

        $products = Product::with('components.component')
            ->whereIn('id', $invoice->items->pluck('product_id')->filter()->unique())
            ->get()
            ->keyBy('id');

        foreach ($invoice->items as $item) {
            $product = $products->get($item->product_id);

            $warrantyType = $product?->warranty_type ?? Product::WARRANTY_NONE;
            $warrantyMonths = (int) ($product?->warranty_months ?? 0);
            $hasWarranty = $warrantyType !== Product::WARRANTY_NONE && $warrantyMonths > 0;

            SaleItem::create([
                'sale_id' => $sale->id,
                'product_id' => $item->product_id,
                'product_name' => $item->product_name ?? $product?->name,
                'product_sku' => $item->product_sku ?? $product?->sku,
                'source_item_id' => $item->id,
                'source_item_type' => InvoiceItem::class,
                'price_category' => $item->price_category,
                'quantity' => $item->quantity,
                'unit_price' => $item->unit_price,
                'unit_cost' => $product ? ProductCosting::unitCost($product) : 0,
                'total_price' => $item->sub_total,
                'tax_class' => $item->tax_class,
                'tax_rate' => $item->tax_rate,
                'tax_amount' => $item->tax_amount,
                'warranty_type' => $hasWarranty ? $warrantyType : null,
                'warranty_months' => $hasWarranty ? $warrantyMonths : null,
                'warranty_expires_at' => $hasWarranty ? now()->addMonths($warrantyMonths) : null,
            ]);
        }

        return $sale;
    }
}
