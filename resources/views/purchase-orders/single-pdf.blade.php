<x-pdf-layout
    doc-title="Purchase Order"
    :doc-ref="$purchaseOrder->po_number"
    :branch="$purchaseOrder->branch">
    <x-slot:styles>
        /* VISUALS */
        .arrow-cell { text-align: center; font-size: 20px; color: #047857; font-weight: bold; vertical-align: middle; }
        .vendor-box { color: #666; }

        /* STATUS BADGES */
        .badge-draft { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
        .badge-pending_approval { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
        .badge-ordered { background: #dbeafe; color: #1e40af; border: 1px solid #93c5fd; }
        .badge-partial { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
        .badge-received { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
        .badge-cancelled { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }

        /* REQUEST META STRIP */
        .request-strip { margin-bottom: 12px; }

        /* AUDIT GRID */
        .audit-grid { width: 100%; border-collapse: collapse; }
        .audit-grid td { width: 25%; vertical-align: top; border: 1px solid #eee; padding: 8px; }
        .audit-label { font-size: 8px; text-transform: uppercase; color: #777; margin-bottom: 2px; }
        .audit-val { font-weight: bold; font-size: 10px; }
        .audit-date { font-size: 8px; color: #555; margin-top: 2px; }
        .audit-pending { color: #999; font-style: italic; }

        /* TOTALS & NOTES */
        .grand-total-cell { background: #ecfdf5; border-top: 2px solid #047857; }
        .grand-total-amt { font-size: 11px; }
        .notes-box { border: 1px solid #e2e8f0; padding: 10px; font-style: italic; }

        /* SIGNATURES */
        .signature-block { margin-top: 40px; border-top: 1px dashed #ccc; padding-top: 10px; }
    </x-slot:styles>

    @php
        $statusLabels = [
            'draft' => 'Awaiting confirmation',
            'pending_approval' => 'Awaiting approval',
            'ordered' => 'Confirmed',
            'partial' => 'Part received',
            'received' => 'Received',
            'cancelled' => 'Cancelled',
        ];
        $statusKey = array_key_exists($purchaseOrder->status, $statusLabels) ? $purchaseOrder->status : 'draft';
    @endphp

    <div class="request-strip">
        <table class="meta-table" style="background: #ecfdf5; border: 1px solid #a7f3d0; padding: 6px;">
            <tr>
                <td width="33%"><strong>Requested By:</strong><br> {{ $purchaseOrder->requestedBy->name ?? 'System' }}</td>
                <td width="33%"><strong>Current Status:</strong><br>
                    <span class="badge badge-{{ $statusKey }}">{{ $statusLabels[$statusKey] }}</span>
                </td>
                <td width="33%" align="right"><strong>Order Date:</strong><br> {{ $purchaseOrder->order_date ? $purchaseOrder->order_date->format('d M Y') : '—' }}</td>
            </tr>
        </table>
    </div>

    <div class="section-title">Vendor & Shipping Information</div>
    <table class="info-table">
        <tr>
            <th width="45%">Vendor / Supplier</th>
            <th width="10%"></th>
            <th width="45%">Ship To (Delivery Address)</th>
        </tr>
        <tr>
            <td>
                <strong>{{ $purchaseOrder->supplier->name ?? 'Unknown Supplier' }}</strong><br>
                <span class="vendor-box">
                    {{ $purchaseOrder->supplier->address ?? '' }}<br>
                    Email: {{ $purchaseOrder->supplier->email ?? 'N/A' }}
                </span>
            </td>
            <td class="arrow-cell">&rarr;</td>
            <td>
                <strong>{{ $purchaseOrder->branch->name ?? 'Unknown Branch' }}</strong><br>
                <span class="vendor-box">
                    {{ $purchaseOrder->branch->location ?? 'Head Office' }}<br>
                    Expected Delivery: <strong>{{ $purchaseOrder->expected_delivery_date ? $purchaseOrder->expected_delivery_date->format('d M Y') : 'TBD' }}</strong>
                </span>
            </td>
        </tr>
    </table>

    <div class="section-title">Order Items</div>
    <table class="info-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="40%">Product Name</th>
                <th width="15%">SKU</th>
                <th width="10%" class="text-right">Qty</th>
                <th width="15%" class="text-right">Unit Cost</th>
                <th width="15%" class="text-right">Line Total</th>
            </tr>
        </thead>
        <tbody>
            @foreach($purchaseOrder->items as $item)
            <tr>
                <td align="center">{{ $loop->iteration }}</td>
                <td>{{ $item->product->name ?? 'Item Removed' }}</td>
                <td style="font-family: monospace;">{{ $item->product->sku ?? '—' }}</td>
                <td class="text-right font-bold">{{ number_format($item->quantity_ordered) }}</td>
                <td class="text-right">{{ number_format($item->unit_cost, 2) }}</td>
                <td class="text-right font-bold">{{ number_format($item->total_cost, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr>
                <td colspan="5" class="text-right font-bold grand-total-cell">GRAND TOTAL (KES)</td>
                <td class="text-right font-bold grand-total-cell grand-total-amt">
                    {{ number_format($purchaseOrder->total_amount, 2) }}
                </td>
            </tr>
        </tfoot>
    </table>

    @if($purchaseOrder->notes)
    <div class="section-title">Notes & Instructions</div>
    <div class="notes-box">
        {{ $purchaseOrder->notes }}
    </div>
    @endif

    <div class="section-title">Authorization Audit Trail</div>
    <table class="audit-grid" cellspacing="0">
        <tr>
            <td>
                <div class="audit-label">1. Requested By</div>
                <div class="audit-val">{{ $purchaseOrder->requestedBy->name ?? 'System' }}</div>
                <div class="audit-date">{{ optional($purchaseOrder->requested_at)->format('d M Y') ?? $purchaseOrder->created_at?->format('d M Y') ?? '—' }}</div>
            </td>

            <td>
                <div class="audit-label">2. Approved By</div>
                <div class="audit-val">{{ $purchaseOrder->approvedBy->name ?? '—' }}</div>
                <div class="audit-date">
                    @if($purchaseOrder->approved_at)
                        {{ $purchaseOrder->approved_at->format('d M Y') }}
                    @else
                        <span class="audit-pending">Pending</span>
                    @endif
                </div>
            </td>

            <td>
                <div class="audit-label">3. Received By</div>
                <div class="audit-val">{{ $purchaseOrder->receivedBy->name ?? '—' }}</div>
                <div class="audit-date">
                    @if($purchaseOrder->received_at)
                        {{ $purchaseOrder->received_at->format('d M Y') }}
                    @else
                        <span class="audit-pending">Pending Receipt</span>
                    @endif
                </div>
            </td>
        </tr>
    </table>

    <div class="signature-block">
         <table class="w-full">
            <tr>
                <td width="50%"><strong>Authorized Signatory:</strong> _________________________</td>
                <td width="50%" align="right"><strong>Vendor Acceptance:</strong> _________________________</td>
            </tr>
        </table>
    </div>
</x-pdf-layout>
