<x-pdf-receipt
    doc-title="Payment Receipt"
    :branch="$invoice->branch"
    :footer-note="$invoice->status === 'void' ? 'VOIDED — not a valid receipt' : ($invoice->status === 'draft' ? 'DRAFT — not a valid receipt' : null)">

    <table class="meta">
        <tr>
            <td class="label">Receipt #</td>
            <td class="value">{{ $invoice->invoice_number }}</td>
        </tr>
        <tr>
            <td class="label">Date</td>
            <td class="value">{{ $invoice->invoice_date->format('d M Y') }}</td>
        </tr>
        <tr>
            <td class="label">Served by</td>
            <td class="value">{{ $invoice->user->name ?? 'System' }}</td>
        </tr>
        <tr>
            <td class="label">Customer</td>
            <td class="value">{{ $invoice->customer->name ?? 'Walk-in' }}</td>
        </tr>
        @if($invoice->customer?->phone)
        <tr>
            <td class="label">Phone</td>
            <td class="value">{{ $invoice->customer->phone }}</td>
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
            @foreach($invoice->items as $item)
            <tr>
                <td>
                    {{ $item->product_name ?? $item->product?->name ?? 'Item' }}
                    @if($item->price_category === 'offer')
                    <br><span class="muted">Offer price</span>
                    @endif
                    <br><span class="muted">@ {{ number_format($item->unit_price, 2) }}</span>
                </td>
                <td class="qty">x{{ \App\Support\Quantity::format($item->quantity) }}@if($item->product?->unit?->sold_by === \App\Models\Unit::SOLD_BY_MEASURE) {{ strtolower($item->product->unit->name) }}@endif</td>
                <td class="amt">{{ number_format($item->sub_total, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
    </table>

    <div class="rule"></div>

    @php $balance = $invoice->total_amount - $invoice->paid_amount; @endphp
    <table class="totals">
        <tr>
            <td class="label">{{ ($invoice->tax_amount ?? 0) > 0 ? 'Net (excl. tax)' : 'Subtotal' }}</td>
            <td class="value">{{ number_format(($invoice->tax_amount ?? 0) > 0 ? $invoice->total_amount - $invoice->tax_amount : $invoice->sub_total, 2) }}</td>
        </tr>
        @if($invoice->discount_amount > 0)
        <tr>
            <td class="label">Discount</td>
            <td class="value">-{{ number_format($invoice->discount_amount, 2) }}</td>
        </tr>
        @endif
        @if($invoice->tax_amount > 0)
        <tr>
            <td class="label">VAT</td>
            <td class="value">{{ number_format($invoice->tax_amount, 2) }}</td>
        </tr>
        @endif
        <tr class="grand">
            <td class="label">TOTAL</td>
            <td class="value">{{ number_format($invoice->total_amount, 2) }}</td>
        </tr>
        <tr>
            <td class="label">Paid</td>
            <td class="value">{{ number_format($invoice->paid_amount, 2) }}</td>
        </tr>
        @if($invoice->status === 'refunded')
        <tr class="balance">
            <td class="label">REFUNDED</td>
            <td class="value">{{ number_format($invoice->paid_amount, 2) }}</td>
        </tr>
        @elseif($balance < -0.01)
        <tr class="balance">
            <td class="label">CHANGE</td>
            <td class="value">{{ number_format(abs($balance), 2) }}</td>
        </tr>
        @elseif($balance > 0.01)
        <tr class="balance">
            <td class="label">BALANCE DUE</td>
            <td class="value">{{ number_format($balance, 2) }}</td>
        </tr>
        @endif
    </table>

    @if($invoice->payments->count() > 0)
    <div class="rule"></div>
    <table class="meta payment">
        <tr>
            <td class="label bold" colspan="2">Payments</td>
        </tr>
        @foreach($invoice->payments as $payment)
        <tr>
            <td class="label">
                {{ ucfirst($payment->method) }}
                @if($payment->transaction_ref)
                    <br><span class="muted">{{ $payment->transaction_ref }}</span>
                @endif
            </td>
            <td class="value">{{ number_format($payment->amount, 2) }}</td>
        </tr>
        @endforeach
    </table>
    @endif

    @if(in_array($invoice->status, ['void', 'draft', 'refunded']))
    <div class="center">
        <span class="status-stamp">{{ strtoupper($invoice->status) }}</span>
    </div>
    @endif
</x-pdf-receipt>
