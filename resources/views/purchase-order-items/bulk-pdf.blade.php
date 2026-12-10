<x-pdf-layout doc-title="PO Items Report" :doc-ref="'PO-ITEM-' . now()->timestamp">
    <x-slot:styles>
        /* STATS GRID */
        .stats-table { width: 100%; border-spacing: 10px; margin-bottom: 15px; }
        .stat-box { padding: 8px; border: 1px solid #ddd; text-align: center; background: #f9fafb; }
        .stat-label { font-size: 8px; text-transform: uppercase; color: #6b7280; }
        .stat-value { font-size: 14px; font-weight: bold; color: #111827; }
        .stat-value-accent { color: #047857; }

        .ref-cell { font-family: monospace; }
        .amt-cell { font-weight: bold; color: #047857; text-align: right; }
    </x-slot:styles>

    <table class="stats-table">
        <tr>
            <td width="33%">
                <div class="stat-box">
                    <div class="stat-label">Total Qty</div>
                    <div class="stat-value">{{ number_format($items->sum('quantity_ordered')) }}</div>
                </div>
            </td>
            <td width="33%">
                <div class="stat-box">
                    <div class="stat-label">Total Value (KES)</div>
                    <div class="stat-value stat-value-accent">{{ number_format($items->sum('total_cost'), 2) }}</div>
                </div>
            </td>
            <td width="33%">
                <div class="stat-box">
                    <div class="stat-label">Unique Products</div>
                    <div class="stat-value">{{ $items->unique('product_id')->count() }}</div>
                </div>
            </td>
        </tr>
    </table>

    <table class="data-table">
        <thead>
            <tr>
                <th width="10%">Date</th>
                <th width="12%">PO Ref</th>
                <th width="15%">Supplier</th>
                <th width="12%">Branch</th>
                <th width="20%">Product</th>
                <th width="10%">SKU</th>
                <th width="8%" class="text-right">Qty</th>
                <th width="13%" class="text-right">Total Cost</th>
            </tr>
        </thead>
        <tbody>
            @foreach($items as $item)
                <tr>
                    <td>{{ $item->purchaseOrder->order_date ? $item->purchaseOrder->order_date->format('d M Y') : '-' }}</td>
                    <td class="ref-cell">{{ $item->purchaseOrder->po_number }}</td>
                    <td>{{ $item->purchaseOrder->supplier->name ?? '-' }}</td>
                    <td>{{ $item->purchaseOrder->branch->name ?? '-' }}</td>
                    <td>{{ $item->product->name }}</td>
                    <td>{{ $item->product->sku }}</td>
                    <td align="right">{{ $item->quantity_ordered }}</td>
                    <td class="amt-cell">{{ number_format($item->total_cost, 2) }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>
</x-pdf-layout>
