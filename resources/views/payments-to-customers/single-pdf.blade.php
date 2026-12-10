<x-pdf-layout
    doc-title="Payment Voucher"
    :doc-ref="'PV-' . $payment->id"
    :branch="$payment->branch"
    footer-note="Thank you for your business!">
    <x-slot:styles>
        .voucher-watermark { position: fixed; top: 30%; left: 30%; font-size: 60px; color: rgba(234, 88, 12, 0.05); transform: rotate(-30deg); font-weight: bold; text-transform: uppercase; }

        .id-chip { font-family: monospace; font-size: 12px; background: #eee; padding: 5px; }
        .detail-row { margin-bottom: 8px; }
        .detail-label { font-weight: bold; color: #555; width: 120px; display: inline-block; }

        .amount-box { margin-top: 15px; padding: 10px; background: #ecfdf5; border: 1px solid #a7f3d0; text-align: center; }
        .amount-box .amount-title { font-size: 10px; text-transform: uppercase; }
        .amount-box .amount-value { font-size: 18px; font-weight: bold; color: #047857; }

        .notes-box { margin-top: 15px; padding: 10px; border: 1px dashed #ccc; background: #fafafa; }

        .signature-block { margin-top: 40px; }
        .signature-line { font-size: 9px; color: #777; }
    </x-slot:styles>

    <x-slot:watermark>
        <div class="voucher-watermark">{{ strtoupper($payment->type) }}</div>
    </x-slot:watermark>

    <table class="w-full">
        <tr>
            <td width="70%">
                <div class="font-bold" style="font-size: 10px; color: #555;">Paid From {{ strtoupper($payment->branch->name ?? 'Head Office') }}</div>
                <div style="font-size: 10px; color: #777;">Date: {{ $payment->payment_date->format('d M Y') }}</div>
            </td>
            <td align="right" valign="top">
                <div class="id-chip">ID: PV-{{ $payment->id }}</div>
            </td>
        </tr>
    </table>

    <hr style="border: 0; border-top: 1px solid #eee; margin: 15px 0;">

    <div class="detail-row"><span class="detail-label">Paid To:</span> {{ $payment->customer->name ?? 'Walk-In Customer' }}</div>
    <div class="detail-row"><span class="detail-label">Payment Type:</span> {{ ucfirst($payment->type) }}</div>
    <div class="detail-row"><span class="detail-label">Method:</span> {{ ucfirst($payment->method) }}</div>

    @if($payment->invoice_id || $payment->pos_sale_id)
    <div class="detail-row"><span class="detail-label">Reference:</span>
        {{ $payment->invoice_id ? 'Invoice #'.$payment->invoice->invoice_number : 'POS Receipt #'.$payment->pos_sale->receipt_number }}
    </div>
    @endif

    <div class="amount-box">
        <div class="amount-title">Amount Paid Out</div>
        <div class="amount-value">{{ number_format($payment->amount, 2) }}</div>
    </div>

    @if($payment->notes)
    <div class="notes-box">
        <strong>Notes:</strong> {{ $payment->notes }}
    </div>
    @endif

    <table class="w-full signature-block">
        <tr>
            <td align="center" width="50%">
                ________________________<br>
                <span class="signature-line">Authorized By</span><br>
                <strong>{{ $payment->user->name ?? 'Manager' }}</strong>
            </td>
            <td align="center" width="50%">
                ________________________<br>
                <span class="signature-line">Received By</span><br>
                <span class="signature-line">Signature / Name</span>
            </td>
        </tr>
    </table>
</x-pdf-layout>
