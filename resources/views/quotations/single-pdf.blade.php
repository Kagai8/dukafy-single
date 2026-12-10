<x-pdf-layout
    doc-title="Quotation"
    :doc-ref="$quotation->quotation_number"
    :branch="$quotation->branch"
    footer-note="Thank you for your business!">
    <x-slot:styles>
        /* BADGES */
        .badge-draft { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
        .badge-sent { background: #dbeafe; color: #1e40af; border: 1px solid #93c5fd; }
        .badge-accepted { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
        .badge-rejected { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
        .badge-expired { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }

        /* STATUS STRIP */
        .status-strip { margin-bottom: 12px; text-align: right; }

        /* CUSTOMER BOX */
        .bill-to-box { background: #f9f9f9; padding: 10px; border: 1px solid #eee; }

        /* AUDIT GRID */
        .audit-grid { width: 100%; border: 1px solid #eee; margin-top: 10px; }
        .audit-grid td { width: 33%; vertical-align: top; padding: 8px; border-right: 1px solid #eee; }
        .audit-grid td:last-child { border-right: none; }
        .audit-label { font-size: 8px; text-transform: uppercase; color: #777; margin-bottom: 2px; }
        .audit-val { font-weight: bold; font-size: 10px; }
        .audit-date { font-size: 8px; color: #555; }

        /* TOTALS & TERMS */
        .grand-total-row { background: #f1f5f9; }
        .grand-total td { font-size: 12px; padding: 10px; }
        .notes-box { border: 1px dashed #ccc; padding: 8px; font-style: italic; background: #fff; font-size: 9px; }
        .terms-text { font-size: 9px; color: #555; }

        /* SIGNATURES */
        .signature-block { margin-top: 40px; border-top: 1px dashed #ccc; padding-top: 10px; }
    </x-slot:styles>

    @if($quotation->status === 'draft')
        <x-slot:watermark>
            <div class="watermark">DRAFT</div>
        </x-slot:watermark>
    @elseif($quotation->status === 'rejected')
        <x-slot:watermark>
            <div class="watermark" style="color: rgba(220, 38, 38, 0.05);">REJECTED</div>
        </x-slot:watermark>
    @elseif($quotation->status === 'expired')
        <x-slot:watermark>
            <div class="watermark" style="color: rgba(234, 88, 12, 0.05);">EXPIRED</div>
        </x-slot:watermark>
    @endif

    <div class="status-strip">
        <span class="badge badge-{{ $quotation->status }}">{{ $quotation->status }}</span>
    </div>

    <table class="w-full" style="margin-bottom: 20px;">
        <tr>
            <td width="50%" valign="top" class="bill-to-box">
                <div class="audit-label">Quotation For</div>
                <div style="font-size: 11px; font-weight: bold;">{{ $quotation->customer->name }}</div>
                @if($quotation->customer->phone)
                    <div>Tel: {{ $quotation->customer->phone }}</div>
                @endif
                @if($quotation->customer->email)
                    <div>Email: {{ $quotation->customer->email }}</div>
                @endif
                <div style="margin-top: 5px; font-size: 9px; color: #555;">
                    Customer ID: #{{ $quotation->customer_id }}
                </div>
            </td>
            <td width="5%" style="border:none;"></td>
            <td width="45%" valign="top">
                <table class="info-table" style="margin: 0;">
                    <tr>
                        <th width="40%">Quote Date</th>
                        <td align="right">{{ $quotation->quotation_date->format('d M Y') }}</td>
                    </tr>
                    <tr>
                        <th>Valid Until</th>
                        <td align="right" style="color: #047857; font-weight: bold;">
                            {{ $quotation->valid_until ? $quotation->valid_until->format('d M Y') : 'N/A' }}
                        </td>
                    </tr>
                    <tr>
                        <th>Currency</th>
                        <td align="right">KES</td>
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
            @foreach($quotation->items as $item)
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
                @if($quotation->notes)
                    <div class="section-title">Notes / Terms</div>
                    <div class="notes-box">
                        {{ $quotation->notes }}
                    </div>
                @else
                    <div class="section-title">Terms</div>
                    <div class="terms-text">
                        1. Goods once sold are not returnable.<br>
                        2. Prices valid until expiry date.<br>
                        3. Subject to availability.
                    </div>
                @endif
            </td>

            <td width="45%" valign="top">
                <table class="info-table">
                    <tr>
                        <td class="text-right font-bold">{{ ($quotation->tax_amount ?? 0) > 0 ? 'Net (excl. tax)' : 'Subtotal' }}</td>
                        <td align="right" width="40%">{{ number_format(($quotation->tax_amount ?? 0) > 0 ? $quotation->total_amount - $quotation->tax_amount : $quotation->sub_total, 2) }}</td>
                    </tr>
                    @if($quotation->discount_amount > 0)
                    <tr>
                        <td class="text-right">Discount</td>
                        <td align="right" class="text-red">({{ number_format($quotation->discount_amount, 2) }})</td>
                    </tr>
                    @endif
                    @if($quotation->tax_amount > 0)
                    <tr>
                        <td class="text-right">Tax / VAT</td>
                        <td align="right">{{ number_format($quotation->tax_amount, 2) }}</td>
                    </tr>
                    @endif
                    <tr class="grand-total-row">
                        <td class="text-right font-bold grand-total">TOTAL ESTIMATE</td>
                        <td align="right" class="font-bold grand-total">{{ number_format($quotation->total_amount, 2) }}</td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>

    <div class="section-title" style="margin-top: 30px;">System Audit Trail</div>
    <table class="audit-grid" cellspacing="0">
        <tr>
            <td>
                <div class="audit-label">Prepared By</div>
                <div class="audit-val">{{ $quotation->user->name ?? 'System' }}</div>
                <div class="audit-date">{{ $quotation->created_at?->format('d M Y, h:i A') ?? '-' }}</div>
            </td>

            <td>
                <div class="audit-label">Last Updated</div>
                <div class="audit-val">{{ $quotation->updated_at?->diffForHumans() ?? '-' }}</div>
                <div class="audit-date">{{ $quotation->updated_at?->format('d M Y, h:i A') ?? '-' }}</div>
            </td>

            <td>
                <div class="audit-label">Status</div>
                <div class="audit-val">{{ strtoupper($quotation->status) }}</div>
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
                    <strong>Client Acceptance:</strong><br><br>
                    __________________________________
                </td>
            </tr>
        </table>
    </div>
</x-pdf-layout>
