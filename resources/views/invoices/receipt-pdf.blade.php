<x-pdf-layout
    doc-title="Receipt"
    :doc-ref="$invoice->invoice_number"
    :branch="$invoice->branch"
    :footer-note="\App\Models\CompanySetting::active()?->receipt_footer ?: 'Thank you for your business!'"
    :show-meta="false"
    :compact="true">
    <x-slot:styles>
        /* RECEIPT HEADER STRIP */
        .receipt-meta { border-bottom: 1px solid #ddd; padding-bottom: 8px; margin-bottom: 10px; }
        .receipt-meta .label { font-size: 8px; text-transform: uppercase; color: #777; }

        /* TABLE OVERRIDES */
        .receipt-table th { background: #f3f4f6; color: #555; border-bottom: 1px solid #ddd; }
        .receipt-table td { border-bottom: 1px solid #eee; }
        .totals-row td { border-bottom: none; padding-top: 2px; padding-bottom: 2px; }

        /* PAYMENT SECTION */
        .payment-box { border: 1px dashed #aaa; padding: 10px; background: #fafafa; margin-top: 15px; }
        .payment-box .box-title { font-size: 10px; color: #555; border-bottom: 1px solid #ccc; padding-bottom: 5px; margin-bottom: 5px; }
        .payment-box .empty-note { text-align: center; color: #999; padding: 5px; }

        /* STATUS STAMPS */
        .status-paid { color: #16a34a; border: 2px solid #16a34a; padding: 5px 10px; transform: rotate(-5deg); display: inline-block; font-weight: bold; font-size: 14px; }
        .status-partial { color: #b45309; border: 2px solid #d97706; padding: 5px 10px; display: inline-block; font-weight: bold; }
        .status-unpaid { color: #dc2626; border: 2px solid #dc2626; padding: 5px 10px; display: inline-block; font-weight: bold; }
        .status-refunded { color: #7e22ce; border: 2px solid #7e22ce; padding: 5px 10px; display: inline-block; font-weight: bold; }

        .grand-total-amt { font-size: 14px; }
        .footer-line { margin-top: 30px; text-align: center; font-size: 9px; color: #777; }
    </x-slot:styles>

    <table class="w-full receipt-meta">
        <tr>
            <td width="60%" style="vertical-align: top;">
                <div class="label">Received From:</div>
                <div class="font-bold" style="font-size: 13px;">{{ $invoice->customer->name }}</div>
                @if($invoice->customer->phone)
                    <div>{{ $invoice->customer->phone }}</div>
                @endif
            </td>
            <td width="40%" align="right" style="vertical-align: top;">
                <div class="label">Receipt Date:</div>
                <div class="font-bold">{{ $invoice->invoice_date->format('d M Y') }}</div>
            </td>
        </tr>
    </table>

    <table class="receipt-table">
        <thead>
            <tr>
                <th width="50%">Description</th>
                <th width="15%" class="text-center">Qty</th>
                <th width="15%" class="text-right">Price</th>
                <th width="20%" class="text-right">Total</th>
            </tr>
        </thead>
        <tbody>
            @foreach($invoice->items as $item)
            <tr>
                <td>
                    {{ $item->product_name ?? $item->product?->name ?? 'Item' }}
                    @if($item->price_category === 'offer')
                    <br><span style="font-size: 9px; color: #059669;">Offer applied</span>
                    @endif
                </td>
                <td class="text-center">{{ $item->quantity }}</td>
                <td class="text-right">{{ number_format($item->unit_price, 2) }}</td>
                <td class="text-right">{{ number_format($item->sub_total, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
    </table>

    <table class="w-full" style="margin-top: 10px;">
        <tr>
            <td width="60%" style="vertical-align: top; padding-top: 20px;">
                <div class="text-center">
                    @if($invoice->status === 'refunded')
                        <div class="status-refunded">REFUNDED</div>
                    @elseif($invoice->payment_status === 'paid')
                        <div class="status-paid">FULLY PAID</div>
                    @elseif($invoice->payment_status === 'partial')
                        <div class="status-partial">PARTIALLY PAID</div>
                    @else
                        <div class="status-unpaid">UNPAID</div>
                    @endif
                </div>
            </td>
            <td width="40%">
                <table class="w-full">
                    <tr class="totals-row">
                        <td class="text-right font-bold">{{ ($invoice->tax_amount ?? 0) > 0 ? 'Net (excl. tax):' : 'Subtotal:' }}</td>
                        <td class="text-right">{{ number_format(($invoice->tax_amount ?? 0) > 0 ? $invoice->total_amount - $invoice->tax_amount : $invoice->sub_total, 2) }}</td>
                    </tr>
                    @if($invoice->tax_amount > 0)
                    <tr class="totals-row">
                        <td class="text-right font-bold">Tax:</td>
                        <td class="text-right">{{ number_format($invoice->tax_amount, 2) }}</td>
                    </tr>
                    @endif
                    @if($invoice->discount_amount > 0)
                    <tr class="totals-row">
                        <td class="text-right font-bold">Discount:</td>
                        <td class="text-right">({{ number_format($invoice->discount_amount, 2) }})</td>
                    </tr>
                    @endif
                    <tr>
                        <td class="text-right font-bold" style="padding-top:10px;">Grand Total:</td>
                        <td class="text-right font-bold grand-total-amt" style="padding-top:10px;">{{ number_format($invoice->total_amount, 2) }}</td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>

    <div class="payment-box">
        <div class="box-title uppercase font-bold">
            Payment History
        </div>
        @if($invoice->payments->count() > 0)
            <table class="w-full">
                @foreach($invoice->payments as $payment)
                <tr>
                    <td style="padding: 2px;">
                        <span style="color:#555;">{{ $payment->payment_date->format('d/m/Y') }}</span> &mdash;
                        <span class="font-bold">{{ ucfirst(str_replace('_', ' ', $payment->method)) }}</span>
                        @if($payment->transaction_ref)
                            <span style="font-size:9px; color:#777;">(Ref: {{ $payment->transaction_ref }})</span>
                        @endif
                    </td>
                    <td class="text-right" style="padding: 2px;">
                        {{ number_format($payment->amount, 2) }}
                    </td>
                </tr>
                @endforeach

                @php
                    $balance = $invoice->total_amount - $invoice->paid_amount;
                @endphp

                <tr>
                    <td class="text-right font-bold" style="border-top:1px solid #ccc; padding-top:5px;">Total Tendered:</td>
                    <td class="text-right font-bold" style="border-top:1px solid #ccc; padding-top:5px;">{{ number_format($invoice->paid_amount, 2) }}</td>
                </tr>

                @if($invoice->status === 'refunded')
                    <tr>
                        <td class="text-right font-bold text-purple">AMOUNT REFUNDED:</td>
                        <td class="text-right font-bold text-purple">
                            {{ number_format($invoice->paid_amount, 2) }}
                        </td>
                    </tr>
                @elseif($balance < -0.01)
                    <tr>
                        <td class="text-right font-bold">CHANGE:</td>
                        <td class="text-right font-bold text-green">
                            {{ number_format(abs($balance), 2) }}
                        </td>
                    </tr>
                @elseif($balance > 0.01)
                    <tr>
                        <td class="text-right font-bold">BALANCE DUE:</td>
                        <td class="text-right font-bold text-red">
                            {{ number_format($balance, 2) }}
                        </td>
                    </tr>
                @else
                    <tr>
                        <td class="text-right font-bold">BALANCE:</td>
                        <td class="text-right font-bold text-green">
                            0.00
                        </td>
                    </tr>
                @endif
            </table>
        @else
            <div class="empty-note">No payments recorded.</div>
        @endif
    </div>

    <div class="footer-line">
        <p>Served by: {{ $invoice->user->name }} | {{ now()->format('d/m/Y H:i:s') }}</p>
    </div>
</x-pdf-layout>
