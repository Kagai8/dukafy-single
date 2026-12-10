<x-pdf-layout
    doc-title="Product Detail Slip"
    :doc-ref="'ITEM-' . str_pad($item->id, 6, '0', STR_PAD_LEFT)"
    :show-meta="false"
    :compact="true">
    <x-slot:styles>
        .label { font-size: 8px; text-transform: uppercase; color: #777; margin-bottom: 2px; letter-spacing: 0.5px; }
        .value { font-size: 11px; font-weight: bold; color: #1f2937; margin-bottom: 10px; }

        .product-box { background: #f9fafb; padding: 10px; border: 1px solid #eee; margin-bottom: 15px; }
        .context-title { border-bottom: 1px solid #eee; margin-bottom: 5px; }
        .context-block { margin-bottom: 15px; }

        .price-badge { background: #e0f2fe; color: #0369a1; padding: 2px 6px; border-radius: 4px; font-size: 8px; border: 1px solid #bae6fd; }

        .total-box { background: #ecfdf5; border: 1px dashed #047857; padding: 10px; text-align: center; margin-top: 15px; border-radius: 4px; }
        .total-label { font-size: 10px; color: #047857; text-transform: uppercase; }
        .total-amt { font-size: 16px; font-weight: bold; color: #047857; }
        .total-amt-muted { color: #555; }

        .record-note { text-align: center; margin-top: 20px; font-size: 8px; color: #999; }
    </x-slot:styles>

    <table class="w-full" style="margin-bottom: 15px;">
        <tr>
            <td width="70%">
                <div style="font-size: 12px; font-weight: bold; color: #047857;">ITEM SUMMARY</div>
                <div style="font-size: 9px; color: #555;">Record ID: ITEM-{{ str_pad($item->id, 6, '0', STR_PAD_LEFT) }}</div>
            </td>
            <td width="30%" align="right">
                <div class="label">Generated Date</div>
                <div style="font-size: 9px;">{{ now()->format('d M Y, h:i A') }}</div>
            </td>
        </tr>
    </table>

    <div class="product-box">
        <div class="label">Product Name</div>
        <div class="value" style="font-size: 13px;">{{ $item->product_name ?? $item->product?->name ?? 'Unknown Product' }}</div>

        <table class="w-full">
            <tr>
                <td>
                    <div class="label">SKU / Code</div>
                    <div class="value">{{ $item->product_sku ?? $item->product?->sku ?? '-' }}</div>
                </td>
                <td>
                    <div class="label">Price Category</div>
                    <div class="value"><span class="price-badge">{{ ucfirst($item->price_category) }}</span></div>
                </td>
            </tr>
        </table>
    </div>

    <div class="context-block">
        <div class="label context-title">Transaction Context</div>
        <table class="w-full">
            <tr>
                <td width="33%">
                    <div class="label">Sale Reference</div>
                    <div class="value" style="font-family: monospace;">{{ $item->sale->reference_no }}</div>
                </td>
                <td width="33%">
                    <div class="label">Store</div>
                    <div class="value">{{ \App\Models\CompanySetting::active()?->name ?? '-' }}</div>
                </td>
                <td width="33%">
                    <div class="label">Transaction Date</div>
                    <div class="value">{{ $item->sale->created_at?->format('d M Y') ?? '-' }}</div>
                </td>
            </tr>
            <tr>
                <td colspan="3">
                    <div class="label">Customer</div>
                    <div class="value">{{ $item->sale->customer->name ?? 'Walk-in Customer' }}</div>
                </td>
            </tr>
        </table>
    </div>

    <div class="total-box">
        <table class="w-full">
            <tr>
                <td align="center" style="border-right: 1px solid #a7f3d0;">
                    <div class="total-label">Quantity</div>
                    <div class="total-amt total-amt-muted">{{ $item->quantity }}</div>
                </td>
                <td align="center" style="border-right: 1px solid #a7f3d0;">
                    <div class="total-label">Unit Price</div>
                    <div class="total-amt total-amt-muted" style="font-size: 12px;">{{ number_format($item->unit_price, 2) }}</div>
                </td>
                <td align="center">
                    <div class="total-label">Line Total</div>
                    <div class="total-amt">{{ number_format($item->total_price, 2) }}</div>
                </td>
            </tr>
        </table>
    </div>

    <div class="record-note">
        This is a system generated record.
    </div>
</x-pdf-layout>
