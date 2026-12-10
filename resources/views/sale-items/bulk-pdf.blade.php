<x-pdf-layout doc-title="Item Sales Report" :doc-ref="'ITM-REG-' . now()->timestamp">
    <x-slot:styles>
        .ref-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .amount-cell { text-align: right; font-family: monospace; font-weight: bold; }
        .total-row { font-weight: bold; background-color: #eee !important; border-top: 2px solid #047857; color: #333; }

        .badge-retail { color: #0284c7; font-weight: bold; font-size: 8px; }
        .badge-wholesale { color: #7c2d12; font-weight: bold; font-size: 8px; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="12%">Date</th>
                <th width="20%">Product</th>
                <th width="8%">Type</th>
                <th width="8%" class="amount-cell">Qty</th>
                <th width="10%" class="amount-cell">Unit Price</th>
                <th width="12%" class="amount-cell">Total</th>
                <th width="12%">Ref</th>
                <th width="10%">Branch</th>
                <th width="8%">Customer</th>
            </tr>
        </thead>
        <tbody>
            @foreach($items as $item)
                <tr>
                    <td>{{ $item->sale->created_at?->format('d M Y') ?? '-' }}</td>
                    <td>{{ $item->product_name ?? $item->product?->name ?? 'Unknown' }}</td>
                    <td>
                        <span class="{{ $item->price_category === 'retail' ? 'badge-retail' : 'badge-wholesale' }}">
                            {{ strtoupper(substr($item->price_category, 0, 4)) }}
                        </span>
                    </td>
                    <td class="amount-cell">{{ $item->quantity }}</td>
                    <td class="amount-cell">{{ number_format($item->unit_price, 2) }}</td>
                    <td class="amount-cell" style="color: #047857;">{{ number_format($item->total_price, 2) }}</td>
                    <td class="ref-cell">{{ $item->sale->reference_no }}</td>
                    <td>{{ $item->sale->branch->name ?? '-' }}</td>
                    <td>{{ $item->sale->customer->name ?? 'Walk-in' }}</td>
                </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="3" align="right">TOTALS:</td>
                <td class="amount-cell">{{ number_format($items->sum('quantity')) }}</td>
                <td></td>
                <td class="amount-cell">{{ number_format($items->sum('total_price'), 2) }}</td>
                <td colspan="3"></td>
            </tr>
        </tfoot>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Records:</strong> {{ $items->count() }} &nbsp;|&nbsp;
        <strong>Avg Unit Price:</strong> {{ number_format($items->avg('unit_price') ?? 0, 2) }}
    </div>
</x-pdf-layout>
