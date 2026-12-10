<x-pdf-layout
    doc-title="Payment Receipt"
    :doc-ref="$payment->transaction_ref"
    :branch="$payment->branch"
    footer-note="Thank you for your business!">
    <x-slot:styles>
        .paid-stamp { color: #15803d; font-weight: bold; margin-top: 5px; }
        .detail-label { font-weight: bold; color: #555; width: 120px; display: inline-block; }
        .detail-row { margin-bottom: 8px; }

        .amount-box { margin-top: 15px; padding: 10px; background: #ecfdf5; border: 1px solid #a7f3d0; text-align: center; }
        .amount-box .amount-title { font-size: 10px; text-transform: uppercase; }
        .amount-box .amount-value { font-size: 18px; font-weight: bold; color: #047857; }

        .receipt-thanks { text-align: center; margin-top: 20px; font-size: 9px; color: #aaa; }
    </x-slot:styles>

    <div class="receipt-head">
        <table class="w-full">
            <tr>
                <td width="70%">
                    <div class="font-bold" style="font-size: 10px; color: #555;">Received By {{ strtoupper($payment->branch->name ?? 'Head Office') }}</div>
                    <div style="font-size: 10px; color: #777;">Date: {{ $payment->payment_date->format('d M Y, h:i A') }}</div>
                </td>
                <td align="right">
                    <div style="font-family: monospace; font-size: 12px;">{{ $payment->transaction_ref }}</div>
                    <div class="paid-stamp">PAID</div>
                </td>
            </tr>
        </table>
    </div>

    <hr style="border: 0; border-top: 1px solid #eee; margin: 15px 0;">

    <div class="detail-row"><span class="detail-label">Customer:</span> {{ $payment->payable->customer->name ?? 'Walk-In Customer' }}</div>
    <div class="detail-row"><span class="detail-label">Payment Method:</span> {{ ucfirst(str_replace('_', ' ', $payment->method ?? '-')) }}</div>
    <div class="detail-row"><span class="detail-label">Received By:</span> {{ $payment->user->name ?? 'System' }}</div>

    <div class="amount-box">
        <div class="amount-title">Amount Received</div>
        <div class="amount-value">{{ number_format($payment->amount, 2) }}</div>
    </div>

    <div class="receipt-thanks">
        Thank you for your business.
    </div>
</x-pdf-layout>
