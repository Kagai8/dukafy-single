<x-pdf-layout doc-title="Adjustment Request" :doc-ref="'#' . str_pad($adjustmentRequest->id, 6, '0', STR_PAD_LEFT)" :branch="$adjustmentRequest->branch" :show-meta="true">
    <x-slot:styles>
        .status-badge { font-weight: bold; padding: 2px 6px; border-radius: 3px; text-transform: uppercase; font-size: 9px; display: inline-block; }
        .status-approved { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
        .status-rejected { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
        .status-pending { background: #fef9c3; color: #854d0e; border: 1px solid #fde047; }
        .status-draft { background: #f3f4f6; color: #374151; border: 1px solid #e5e7eb; }

        .type-in { color: #15803d; font-weight: bold; }
        .type-out { color: #b91c1c; font-weight: bold; }

        .audit-grid { width: 100%; border-collapse: collapse; margin-top: 10px; }
        .audit-grid td { width: 50%; vertical-align: top; border: 1px solid #eee; padding: 10px; }
        .audit-label { font-size: 8px; text-transform: uppercase; color: #777; margin-bottom: 4px; }
        .audit-val { font-weight: bold; font-size: 11px; color: #333; }
        .audit-date { font-size: 9px; color: #555; margin-top: 2px; }

        .status-now { margin-bottom: 15px; font-size: 9px; }
    </x-slot:styles>

    @php
        $s = $adjustmentRequest->status;
        $statusClass = $s === 'approved' ? 'status-approved' : ($s === 'rejected' ? 'status-rejected' : ($s === 'draft' ? 'status-draft' : 'status-pending'));
    @endphp

    <div class="status-now">
        <strong>Current Status:</strong>
        <span class="status-badge {{ $statusClass }}">{{ str_replace('_', ' ', $s) }}</span>
    </div>

    <div class="section-title">Request Overview</div>
    <table class="info-table">
        <tr>
            <th width="20%">Reason Code</th>
            <td width="30%">{{ $adjustmentRequest->reason->name ?? 'N/A' }}</td>
            <th width="20%">Adjustment Type</th>
            <td width="30%">
                @if($adjustmentRequest->type === 'in')
                    <span class="type-in">STOCK IN (+)</span>
                @else
                    <span class="type-out">STOCK OUT (-)</span>
                @endif
            </td>
        </tr>
        <tr>
            <th>Target Branch</th>
            <td colspan="3">{{ $adjustmentRequest->branch->name ?? 'N/A' }}</td>
        </tr>
    </table>

    <div class="section-title">Item Details</div>
    <table class="info-table">
        <thead>
            <tr>
                <th>Product Name</th>
                <th>SKU</th>
                <th style="text-align: right;">Quantity Adjusted</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><strong>{{ $adjustmentRequest->product->name ?? 'Unknown Product' }}</strong></td>
                <td style="font-family: monospace;">{{ $adjustmentRequest->product->sku ?? '—' }}</td>
                <td style="text-align: right; font-weight: bold; font-size: 11px;">
                    {{ $adjustmentRequest->type === 'out' ? '-' : '+' }}{{ number_format($adjustmentRequest->quantity) }}
                </td>
            </tr>
        </tbody>
    </table>

    @if($adjustmentRequest->notes)
        <div class="section-title">Notes / Remarks</div>
        <div style="border: 1px solid #e2e8f0; padding: 10px; background: #f8fafc; border-radius: 4px; font-style: italic;">
            "{{ $adjustmentRequest->notes }}"
        </div>
    @endif

    <div class="section-title">Workflow Audit Trail</div>
    <table class="audit-grid">
        <tr>
            <td>
                <div class="audit-label">Step 1: Requested By</div>
                <div class="audit-val">{{ $adjustmentRequest->requester->name ?? 'Unknown User' }}</div>
                <div class="audit-date">
                    {{ $adjustmentRequest->created_at?->format('d M Y, h:i A') }}
                </div>
            </td>

            <td>
                <div class="audit-label">Step 2: Review &amp; Approval</div>
                <div class="audit-val">
                    @if($adjustmentRequest->status === 'approved')
                        <span style="color:#15803d;">Approved by {{ $adjustmentRequest->approver->name ?? 'Admin' }}</span>
                    @elseif($adjustmentRequest->status === 'rejected')
                        <span style="color:#b91c1c;">Rejected by {{ $adjustmentRequest->approver->name ?? 'Admin' }}</span>
                    @elseif($adjustmentRequest->status === 'draft')
                        <span style="color:#666;">Draft - Not Submitted</span>
                    @else
                        <span style="color:#eab308; font-style:italic;">Pending Management Review</span>
                    @endif
                </div>
                <div class="audit-date">
                    @if($adjustmentRequest->approved_at)
                        {{ $adjustmentRequest->approved_at->format('d M Y, h:i A') }}
                    @else
                        —
                    @endif
                </div>
            </td>
        </tr>
    </table>

    <div style="margin-top: 40px; border-top: 1px dashed #ccc; padding-top: 10px;">
        <table width="100%">
            <tr>
                <td width="50%"><strong>Requester Sign:</strong> __________________</td>
                <td width="50%" align="right"><strong>Approver Sign:</strong> __________________</td>
            </tr>
        </table>
    </div>
</x-pdf-layout>
