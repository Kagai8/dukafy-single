<x-pdf-layout
    doc-title="Tax Invoice"
    :doc-ref="$invoice->invoice_number"
    :branch="$invoice->branch"
    footer-note="Thank you for your business!">
    <x-slot:styles>
        /* BADGES */
        .badge-draft { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
        .badge-posted { background: #dbeafe; color: #1e40af; border: 1px solid #93c5fd; }
        .badge-void { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
        .badge-refunded { background: #f3e8ff; color: #6b21a8; border: 1px solid #d8b4fe; }

        .pay-paid { color: #16a34a; border: 1px solid #16a34a; }
        .pay-partial { color: #b45309; border: 1px solid #d97706; }
        .pay-unpaid { color: #dc2626; border: 1px solid #dc2626; }

        /* STATUS STRIP */
        .status-strip { margin-bottom: 12px; text-align: right; }
        .status-strip .badge { margin-left: 4px; }

        /* BILL-TO BOX */
        .bill-to-box { background: #f9f9f9; padding: 10px; border: 1px solid #eee; }

        /* AUDIT GRID */
        .audit-grid { width: 100%; border: 1px solid #eee; margin-top: 10px; }
        .audit-grid td { width: 25%; vertical-align: top; padding: 8px; border-right: 1px solid #eee; }
        .audit-grid td:last-child { border-right: none; }
        .audit-label { font-size: 8px; text-transform: uppercase; color: #777; margin-bottom: 2px; }
        .audit-val { font-weight: bold; font-size: 10px; }
        .audit-date { font-size: 8px; color: #555; }
        .audit-empty { color: #ccc; }
        .audit-void { background: #fef2f2; }
        .audit-refund { background: #f3e8ff; }
        .audit-refund-label { color: #6b21a8; }
        .audit-reason { font-size: 8px; font-style: italic; margin-top: 2px; }

        /* TOTALS */
        .grand-total-row { background: #f1f5f9; }
        .grand-total td { font-size: 12px; padding: 10px; }
        .balance-row td { border-top: 2px solid #ddd; }

        /* NOTES */
        .notes-box { border: 1px dashed #ccc; padding: 8px; font-style: italic; background: #fff; }

        /* SIGNATURES */
        .signature-block { margin-top: 40px; border-top: 1px dashed #ccc; padding-top: 10px; }
    </x-slot:styles>

    @if($invoice->status === 'void')
        <x-slot:watermark>
            <div class="watermark">VOID</div>
        </x-slot:watermark>
    @elseif($invoice->status === 'draft')
        <x-slot:watermark>
            <div class="watermark">DRAFT</div>
        </x-slot:watermark>
    @elseif($invoice->status === 'refunded')
        <x-slot:watermark>
            <div class="watermark" style="color: rgba(128, 0, 128, 0.05);">REFUNDED</div>
        </x-slot:watermark>
    @endif

    <div class="status-strip">
        <span class="badge badge-{{ $invoice->status }}">{{ $invoice->status }}</span>
        <span class="badge pay-{{ $invoice->payment_status }}">{{ $invoice->payment_status }}</span>
    </div>

    <table class="w-full" style="margin-bottom: 20px;">
        <tr>
            <td width="50%" valign="top" class="bill-to-box">
                <div class="audit-label">Bill To Customer</div>
                <div style="font-size: 11px; font-weight: bold;">{{ $invoice->customer->name }}</div>
                @if($invoice->customer->phone)
                    <div>Tel: {{ $invoice->customer->phone }}</div>
                @endif
                @if($invoice->customer->email)
                    <div>Email: {{ $invoice->customer->email }}</div>
                @endif
                <div style="margin-top: 5px; font-size: 9px; color: #555;">
                    Customer ID: #{{ $invoice->customer_id }}
                </div>
            </td>
            <td width="5%" style="border:none;"></td>
            <td width="45%" valign="top">
                <table class="info-table" style="margin: 0;">
                    <tr>
                        <th width="40%">Invoice Date</th>
                        <td align="right">{{ $invoice->invoice_date->format('d M Y') }}</td>
                    </tr>
                    <tr>
                        <th>Due Date</th>
                        <td align="right">{{ $invoice->due_date ? $invoice->due_date->format('d M Y') : 'On Receipt' }}</td>
                    </tr>
                    <tr>
                        <th>Terms</th>
                        <td align="right">{{ ucfirst($invoice->payment_arrangement ?? 'Standard') }}</td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>

    <div class="section-title">Item Details</div>
    <table class="info-table">
        <thead>
            <tr>
                <th width="5%" class="text-center">#</th>
                <th width="45%">Description / Product</th>
                <th width="15%">SKU</th>
                <th width="10%" class="text-center">Qty</th>
                <th width="12%" class="text-right">Unit Price</th>
                <th width="13%" class="text-right">Total</th>
            </tr>
        </thead>
        <tbody>
            @foreach($invoice->items as $item)
            <tr>
                <td align="center">{{ $loop->iteration }}</td>
                <td>
                    <span class="font-bold">{{ $item->product_name ?? $item->product?->name ?? 'Item' }}</span>
                    @if($item->price_category === 'offer' && $item->discount_amount > 0)
                    <br><span style="font-size: 9px; color: #059669;">Offer applied &middot; saved {{ number_format($item->discount_amount, 2) }}</span>
                    @endif
                </td>
                <td style="font-family: monospace; color: #555;">{{ $item->product_sku ?? $item->product?->sku ?? '-' }}</td>
                <td align="center">{{ $item->quantity }}</td>
                <td align="right">{{ number_format($item->unit_price, 2) }}</td>
                <td align="right" class="font-bold">{{ number_format($item->sub_total, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
    </table>

    <table class="w-full">
        <tr>
            <td width="55%" valign="top" style="padding-right: 20px;">

                @if($invoice->payments->count() > 0)
                    <div class="section-title">Payment History</div>
                    <table class="info-table">
                        <thead>
                            <tr>
                                <th>Date</th>
                                <th>Method</th>
                                <th>Ref</th>
                                <th class="text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            @foreach($invoice->payments as $payment)
                            <tr>
                                <td>{{ $payment->payment_date->format('d/m/y') }}</td>
                                <td>{{ ucfirst($payment->method) }}</td>
                                <td style="font-size: 8px;">{{ $payment->transaction_ref ?? '-' }}</td>
                                <td align="right">{{ number_format($payment->amount, 2) }}</td>
                            </tr>
                            @endforeach
                        </tbody>
                    </table>
                @endif

                @if($invoice->notes)
                    <div class="section-title">Notes</div>
                    <div class="notes-box">
                        {{ $invoice->notes }}
                    </div>
                @endif
            </td>

            <td width="45%" valign="top">
                <table class="info-table">
                    <tr>
                        <td class="text-right font-bold">{{ ($invoice->tax_amount ?? 0) > 0 ? 'Net (excl. tax)' : 'Subtotal' }}</td>
                        <td align="right" width="40%">{{ number_format(($invoice->tax_amount ?? 0) > 0 ? $invoice->total_amount - $invoice->tax_amount : $invoice->sub_total, 2) }}</td>
                    </tr>
                    @if($invoice->discount_amount > 0)
                    <tr>
                        <td class="text-right">Discount</td>
                        <td align="right" class="text-red">({{ number_format($invoice->discount_amount, 2) }})</td>
                    </tr>
                    @endif
                    @if($invoice->tax_amount > 0)
                    <tr>
                        <td class="text-right">Tax / VAT</td>
                        <td align="right">{{ number_format($invoice->tax_amount, 2) }}</td>
                    </tr>
                    @endif
                    <tr class="grand-total-row">
                        <td class="text-right font-bold grand-total">GRAND TOTAL</td>
                        <td align="right" class="font-bold grand-total">{{ number_format($invoice->total_amount, 2) }}</td>
                    </tr>
                    <tr>
                        <td class="text-right font-bold">Total Paid</td>
                        <td align="right" class="text-green font-bold">{{ number_format($invoice->paid_amount, 2) }}</td>
                    </tr>

                    @php
                        $balance = $invoice->total_amount - $invoice->paid_amount;
                    @endphp

                    @if($invoice->status === 'refunded')
                        <tr class="balance-row">
                            <td class="text-right font-bold text-purple">AMOUNT REFUNDED</td>
                            <td align="right" class="text-purple font-bold">
                                {{ number_format($invoice->paid_amount, 2) }}
                            </td>
                        </tr>
                    @elseif($balance < -0.01)
                        <tr class="balance-row">
                            <td class="text-right font-bold">CHANGE</td>
                            <td align="right" class="text-green font-bold">
                                {{ number_format(abs($balance), 2) }}
                            </td>
                        </tr>
                    @elseif($balance > 0.01)
                        <tr class="balance-row">
                            <td class="text-right font-bold">BALANCE DUE</td>
                            <td align="right" class="text-red font-bold">
                                {{ number_format($balance, 2) }}
                            </td>
                        </tr>
                    @else
                        <tr class="balance-row">
                            <td class="text-right font-bold">BALANCE</td>
                            <td align="right" class="text-green font-bold">
                                0.00
                            </td>
                        </tr>
                    @endif
                </table>
            </td>
        </tr>
    </table>

    <div class="section-title" style="margin-top: 30px;">System Audit Trail</div>
    <table class="audit-grid" cellspacing="0">
        <tr>
            <td>
                <div class="audit-label">Created By</div>
                <div class="audit-val">{{ $invoice->user->name ?? 'System' }}</div>
                <div class="audit-date">{{ $invoice->created_at?->format('d M Y, h:i A') ?? '-' }}</div>
            </td>

            @if($invoice->status === 'void')
            <td class="audit-void">
                <div class="audit-label text-red">Voided By</div>
                <div class="audit-val text-red">{{ $invoice->voidApprover->name ?? 'N/A' }}</div>
                <div class="audit-date">{{ $invoice->voided_at ? $invoice->voided_at->format('d M Y, h:i A') : '-' }}</div>
                <div class="audit-reason">"{{ $invoice->void_reason }}"</div>
            </td>
            @else
            <td>
                <div class="audit-label">Void Status</div>
                <div class="audit-val audit-empty">-</div>
            </td>
            @endif

            @if($invoice->status === 'refunded')
            <td class="audit-refund">
                <div class="audit-label audit-refund-label">Refunded By</div>
                <div class="audit-val audit-refund-label">{{ $invoice->refunder->name ?? 'N/A' }}</div>
                <div class="audit-date">{{ $invoice->refunded_at ? $invoice->refunded_at->format('d M Y, h:i A') : '-' }}</div>
            </td>
            @else
            <td>
                <div class="audit-label">Refund Status</div>
                <div class="audit-val audit-empty">-</div>
            </td>
            @endif

            <td>
                <div class="audit-label">Last Updated</div>
                <div class="audit-date">{{ $invoice->updated_at?->format('d M Y, h:i A') ?? '-' }}</div>
            </td>
        </tr>
    </table>

    <div class="signature-block">
         <table class="w-full">
            <tr>
                <td width="50%">
                    <strong>Authorized Signature:</strong><br><br>
                    __________________________________
                </td>
                <td width="50%" align="right">
                    <strong>Customer Acknowledgement:</strong><br><br>
                    __________________________________
                </td>
            </tr>
        </table>
    </div>
</x-pdf-layout>
