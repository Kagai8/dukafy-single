<x-pdf-layout
    doc-title="Sales Receipt"
    :doc-ref="$sale->reference_no"
    :branch="$sale->branch"
    footer-note="Thank you for your business!">
    <x-slot:styles>
        /* PAYMENT STATUS BADGES */
        .badge-paid { color: #15803d; border: 1px solid #15803d; }
        .badge-partial { color: #ca8a04; border: 1px solid #ca8a04; }
        .badge-unpaid { color: #dc2626; border: 1px solid #dc2626; }

        .status-strip { margin-bottom: 12px; text-align: right; }

        .sold-to-box { background: #f9f9f9; padding: 10px; border: 1px solid #eee; }
        .sold-to-box .label { font-size: 8px; text-transform: uppercase; color: #777; }

        .grand-total-row { background: #f1f5f9; }
        .grand-total td { padding: 8px; }
    </x-slot:styles>

    <div class="status-strip">
        <span class="badge badge-{{ $sale->payment_status }}">{{ $sale->payment_status }}</span>
    </div>

    <table class="w-full" style="margin-bottom: 20px;">
        <tr>
            <td width="50%" valign="top" class="sold-to-box">
                <div class="label">Sold To</div>
                <div style="font-size: 11px; font-weight: bold;">{{ $sale->customer->name ?? 'Walk-in Customer' }}</div>
                @if($sale->customer && $sale->customer->phone)
                    <div>{{ $sale->customer->phone }}</div>
                @endif
            </td>
            <td width="5%" style="border:none;"></td>
            <td width="45%" valign="top">
                <table class="info-table" style="margin: 0;">
                    <tr>
                        <th width="40%">Date</th>
                        <td align="right">{{ $sale->created_at?->format('d M Y, h:i A') ?? '-' }}</td>
                    </tr>
                    <tr>
                        <th>Source</th>
                        <td align="right">
                            @if(str_contains((string) $sale->source_type, 'Pos')) POS
                            @elseif(str_contains((string) $sale->source_type, 'Invoice')) Invoice
                            @else Direct Sale @endif
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>

    <div class="section-title">Items</div>
    <table class="info-table">
        <thead>
            <tr>
                <th width="5%" class="text-center">#</th>
                <th width="50%">Product</th>
                <th width="10%" class="text-center">Qty</th>
                <th width="15%" class="text-right">Unit Price</th>
                <th width="20%" class="text-right">Total</th>
            </tr>
        </thead>
        <tbody>
            @foreach($sale->items as $item)
            <tr>
                <td align="center">{{ $loop->iteration }}</td>
                <td>
                    <span class="font-bold">{{ $item->product_name ?? $item->product?->name ?? 'Item' }}</span>
                    @if(is_array($item->serials) && count(array_filter($item->serials)))
                        <br><span style="font-size:9px;">IMEI: {{ implode(', ', array_filter($item->serials)) }}</span>
                    @endif
                    @if($item->warranty_type && (int) $item->warranty_months > 0)
                        <br><span style="font-size:9px;">Warranty: {{ $item->warranty_months }} month(s) to {{ optional($item->warranty_expires_at)->format('Y-m-d') }}</span>
                    @endif
                </td>
                <td align="center">{{ $item->quantity }}</td>
                <td align="right">{{ number_format($item->unit_price, 2) }}</td>
                <td align="right" class="font-bold">{{ number_format($item->total_price, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
    </table>

    <table class="w-full" style="margin-top: 10px;">
        <tr>
            <td width="55%"></td>
            <td width="45%">
                <table class="info-table">
                    @if(($sale->tax_amount ?? 0) > 0)
                    <tr>
                        <td class="text-right font-bold">Net (excl. tax)</td>
                        <td align="right">{{ number_format($sale->total_amount - $sale->tax_amount, 2) }}</td>
                    </tr>
                    <tr>
                        <td class="text-right">VAT</td>
                        <td align="right">{{ number_format($sale->tax_amount, 2) }}</td>
                    </tr>
                    @endif
                    <tr class="grand-total-row">
                        <td class="text-right font-bold grand-total">TOTAL AMOUNT</td>
                        <td align="right" class="font-bold grand-total">{{ number_format($sale->total_amount, 2) }}</td>
                    </tr>
                    @php
                        $paid = $sale->payment_status === 'paid'
                            ? (float) $sale->total_amount
                            : ($sale->source && isset($sale->source->paid_amount) ? (float) $sale->source->paid_amount : null);
                        $balance = $paid === null ? null : (float) $sale->total_amount - $paid;
                    @endphp
                    <tr>
                        <td class="text-right font-bold">Amount Paid</td>
                        <td align="right" class="text-green font-bold">{{ $paid === null ? '—' : number_format($paid, 2) }}</td>
                    </tr>
                    @if($balance !== null && $balance > 0.01)
                    <tr>
                        <td class="text-right font-bold text-red">Balance Due</td>
                        <td align="right" class="text-red font-bold">{{ number_format($balance, 2) }}</td>
                    </tr>
                    @elseif($balance !== null && $balance < -0.01)
                    <tr>
                        <td class="text-right font-bold">Change</td>
                        <td align="right" class="text-green font-bold">{{ number_format(abs($balance), 2) }}</td>
                    </tr>
                    @endif
                </table>
            </td>
        </tr>
    </table>
</x-pdf-layout>
