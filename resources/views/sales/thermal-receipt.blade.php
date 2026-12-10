<x-pdf-receipt
    doc-title="Sales Receipt"
    :branch="$sale->branch">

    <table class="meta">
        <tr>
            <td class="label">Receipt #</td>
            <td class="value">{{ $sale->reference_no }}</td>
        </tr>
        <tr>
            <td class="label">Date</td>
            <td class="value">{{ $sale->created_at?->format('d M Y, H:i') ?? '-' }}</td>
        </tr>
        <tr>
            <td class="label">Served by</td>
            <td class="value">{{ $sale->user->name ?? 'System' }}</td>
        </tr>
        <tr>
            <td class="label">Customer</td>
            <td class="value">{{ $sale->customer->name ?? 'Walk-in' }}</td>
        </tr>
        @if($sale->customer?->phone)
        <tr>
            <td class="label">Phone</td>
            <td class="value">{{ $sale->customer->phone }}</td>
        </tr>
        @endif
    </table>

    <div class="rule"></div>

    <table class="items">
        <thead>
            <tr>
                <th>Item</th>
                <th class="qty">Qty</th>
                <th class="amt">Amount</th>
            </tr>
        </thead>
        <tbody>
            @foreach($sale->items as $item)
            <tr>
                <td>
                    {{ $item->product_name ?? $item->product?->name ?? 'Item' }}
                    <br><span class="muted">@ {{ number_format($item->unit_price, 2) }}</span>
                    @if(is_array($item->serials) && count(array_filter($item->serials)))
                        <br><span class="muted">IMEI: {{ implode(', ', array_filter($item->serials)) }}</span>
                    @endif
                    @if($item->warranty_type && (int) $item->warranty_months > 0)
                        <br><span class="muted">Warranty: {{ $item->warranty_months }} month(s) to {{ optional($item->warranty_expires_at)->format('Y-m-d') }}</span>
                    @endif
                </td>
                <td class="qty">x{{ $item->quantity }}</td>
                <td class="amt">{{ number_format($item->total_price, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
    </table>

    <div class="rule"></div>

    @php
        $paid = $sale->payment_status === 'paid'
            ? (float) $sale->total_amount
            : ($sale->source && isset($sale->source->paid_amount) ? (float) $sale->source->paid_amount : null);
        $balance = $paid === null ? null : (float) $sale->total_amount - $paid;
    @endphp
    <table class="totals">
        @if(($sale->tax_amount ?? 0) > 0)
        <tr>
            <td class="label">Net (excl. tax)</td>
            <td class="value">{{ number_format($sale->total_amount - $sale->tax_amount, 2) }}</td>
        </tr>
        <tr>
            <td class="label">VAT</td>
            <td class="value">{{ number_format($sale->tax_amount, 2) }}</td>
        </tr>
        @endif
        <tr class="grand">
            <td class="label">TOTAL</td>
            <td class="value">{{ number_format($sale->total_amount, 2) }}</td>
        </tr>
        <tr>
            <td class="label">Paid</td>
            <td class="value">{{ $paid === null ? '—' : number_format($paid, 2) }}</td>
        </tr>
        @if($balance !== null && $balance > 0.01)
        <tr class="balance">
            <td class="label">BALANCE DUE</td>
            <td class="value">{{ number_format($balance, 2) }}</td>
        </tr>
        @elseif($balance !== null && $balance < -0.01)
        <tr class="balance">
            <td class="label">CHANGE</td>
            <td class="value">{{ number_format(abs($balance), 2) }}</td>
        </tr>
        @endif
    </table>
</x-pdf-receipt>
