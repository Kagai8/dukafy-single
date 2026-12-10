<x-pdf-layout doc-title="Transfer Note" :doc-ref="$stockTransfer->reference" :branch="$stockTransfer->sourceBranch" :show-meta="true">
    <x-slot:styles>
        .arrow-cell { text-align: center; font-size: 20px; color: #047857; font-weight: bold; vertical-align: middle; }
        .badge { padding: 2px 6px; border-radius: 3px; font-weight: bold; font-size: 9px; text-transform: uppercase; }
        .badge-draft { background: #f3f4f6; color: #374151; }
        .badge-initiated { background: #fef9c3; color: #854d0e; }
        .badge-accepted { background: #e0f2fe; color: #075985; }
        .badge-sent { background: #dbeafe; color: #1e40af; }
        .badge-received { background: #dcfce7; color: #15803d; }
        .badge-denied { background: #fee2e2; color: #991b1b; }
        .badge-cancelled { background: #fee2e2; color: #991b1b; }
        .badge-rejected { background: #fee2e2; color: #991b1b; }

        .audit-grid { width: 100%; border-collapse: collapse; margin-top: 10px; }
        .audit-grid td { width: 33%; vertical-align: top; border: 1px solid #eee; padding: 8px; }
        .audit-label { font-size: 8px; text-transform: uppercase; color: #777; margin-bottom: 2px; }
        .audit-val { font-weight: bold; font-size: 10px; }
        .audit-date { font-size: 8px; color: #555; margin-top: 2px; }

        .status-now { margin-bottom: 15px; font-size: 9px; }
    </x-slot:styles>

    @php
        $statusLabels = [
            'draft' => 'Draft',
            'initiated' => 'Awaiting approval',
            'accepted' => 'Ready to send',
            'sent' => 'On the road',
            'received' => 'Received',
            'denied' => 'Denied',
            'cancelled' => 'Cancelled',
            'rejected' => 'Rejected',
        ];
        $statusKey = array_key_exists($stockTransfer->status, $statusLabels) ? $stockTransfer->status : 'draft';
        $statusBadgeClass = 'badge-' . $statusKey;
    @endphp

    <div class="status-now">
        <strong>Current Status:</strong>
        <span class="badge {{ $statusBadgeClass }}">{{ $statusLabels[$statusKey] }}</span>
        &nbsp;|&nbsp; <strong>Initiated By:</strong> {{ $stockTransfer->user->name ?? 'System' }}
    </div>

    <div class="section-title">Logistics Route</div>
    <table class="info-table">
        <tr>
            <th width="40%">Source (Origin)</th>
            <th width="20%"></th>
            <th width="40%">Destination (Target)</th>
        </tr>
        <tr>
            <td>
                <strong>{{ $stockTransfer->sourceBranch->name ?? 'Unknown' }}</strong><br>
                <span style="color:#666;">Code: {{ $stockTransfer->sourceBranch->code ?? 'N/A' }}</span>
            </td>
            <td class="arrow-cell">&rarr;</td>
            <td>
                <strong>{{ $stockTransfer->destinationBranch->name ?? 'Unknown' }}</strong><br>
                <span style="color:#666;">Code: {{ $stockTransfer->destinationBranch->code ?? 'N/A' }}</span>
            </td>
        </tr>
    </table>

    @if($stockTransfer->delivery_type)
        <div class="section-title">Delivery Details</div>
        <table class="info-table">
            <tr>
                <th width="25%">Delivery Method</th>
                <td>{{ ucfirst($stockTransfer->delivery_type) }}</td>
                <th width="25%">Assigned Driver / Carrier</th>
                <td>
                    {{ $stockTransfer->carrier_name ?? $stockTransfer->assignedToUser->name ?? 'N/A' }}
                </td>
            </tr>
            <tr>
                <th>Vehicle / Tracking Ref</th>
                <td>{{ $stockTransfer->tracking_reference ?? 'N/A' }}</td>
                <th>Contact</th>
                <td>{{ $stockTransfer->contact_number ?? 'N/A' }}</td>
            </tr>
        </table>
    @endif

    <div class="section-title">Items Manifest</div>
    <table class="info-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="50%">Product Name</th>
                <th width="25%">SKU</th>
                <th width="20%" style="text-align: right;">Quantity</th>
            </tr>
        </thead>
        <tbody>
            @foreach($stockTransfer->items as $item)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td>{{ $item->product->name ?? 'Item Removed' }}</td>
                    <td style="font-family: monospace;">{{ $item->product->sku ?? '—' }}</td>
                    <td style="text-align: right; font-weight: bold;">{{ number_format($item->quantity) }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    @if($stockTransfer->notes)
        <div class="section-title">Notes</div>
        <div style="border: 1px solid #e2e8f0; padding: 10px; font-style: italic;">
            {{ $stockTransfer->notes }}
        </div>
    @endif

    <div class="section-title">Workflow Audit Trail</div>
    <table class="audit-grid">
        <tr>
            <td>
                <div class="audit-label">Step 1: Initiated By</div>
                <div class="audit-val">{{ $stockTransfer->user->name ?? 'System' }}</div>
                <div class="audit-date">{{ $stockTransfer->created_at?->format('d M Y, h:i A') ?? '—' }}</div>
            </td>

            <td>
                <div class="audit-label">Step 2: Approved By</div>
                <div class="audit-val">{{ $stockTransfer->approvedBy->name ?? '—' }}</div>
                <div class="audit-date">
                    @if($stockTransfer->approved_at)
                        {{ $stockTransfer->approved_at->format('d M Y, h:i A') }}
                    @else
                        <span style="color:#999; font-style:italic;">Pending</span>
                    @endif
                </div>
            </td>

            <td>
                <div class="audit-label">Step 3: Received By</div>
                <div class="audit-val">{{ $stockTransfer->receivedBy->name ?? '—' }}</div>
                <div class="audit-date">
                    @if($stockTransfer->received_at)
                        {{ $stockTransfer->received_at->format('d M Y, h:i A') }}
                    @else
                        <span style="color:#999; font-style:italic;">Pending Receipt</span>
                    @endif
                </div>
            </td>
        </tr>
    </table>

    <div style="margin-top: 40px; border-top: 1px dashed #ccc; padding-top: 10px;">
        <table width="100%">
            <tr>
                <td width="33%"><strong>Dispatched By (Sign):</strong> _________________</td>
                <td width="33%" align="center"><strong>Carrier (Sign):</strong> _________________</td>
                <td width="33%" align="right"><strong>Received By (Sign):</strong> _________________</td>
            </tr>
        </table>
    </div>
</x-pdf-layout>
