<x-pdf-layout doc-title="Purchase Order Report" :doc-ref="'PO-REPORT-' . now()->timestamp">
    <x-slot:styles>
        /* EXECUTIVE SUMMARY CARDS */
        .stats-table { width: 100%; border-spacing: 10px; margin-bottom: 15px; margin-left: -5px; }
        .stat-box { padding: 10px; border-radius: 4px; border: 1px solid #ddd; text-align: center; }

        .stat-gray  { background: #f9fafb; border-color: #e5e7eb; }
        .stat-blue  { background: #eff6ff; border-color: #bfdbfe; }
        .stat-green { background: #f0fdf4; border-color: #bbf7d0; }

        .stat-label { font-size: 8px; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; }
        .stat-value { font-size: 16px; font-weight: bold; margin-top: 4px; color: #111827; }
        .stat-sub   { font-size: 8px; margin-top: 2px; color: #9ca3af; }

        .label-blue { color: #1e40af; }
        .value-blue { color: #1e3a8a; }
        .sub-blue { color: #3b82f6; }
        .label-green { color: #166534; }
        .value-green { color: #14532d; }
        .sub-green { color: #22c55e; }

        /* ROWS */
        .ref-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .status-ordered { color: #1e40af; font-weight: bold; }
        .status-partial { color: #92400e; font-weight: bold; }
        .status-received { color: #15803d; font-weight: bold; }
        .status-draft { color: #6b7280; font-style: italic; }
        .status-pending { color: #92400e; font-weight: bold; }
        .status-cancelled { color: #991b1b; }

        .amt-cell { font-weight: bold; color: #047857; text-align: right; }
        .total-value-cell { background: #fff; font-size: 11px; border-top: 2px solid #047857; }
        .report-note { margin-top: 20px; text-align: left; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px; }
    </x-slot:styles>

    <table class="stats-table">
        <tr>
            {{-- Card 1: Awaiting confirmation --}}
            <td width="33%">
                <div class="stat-box stat-gray">
                    <div class="stat-label">Awaiting Confirmation</div>
                    <div class="stat-value">{{ $purchaseOrders->where('status', 'draft')->count() }}</div>
                    <div class="stat-sub">Supplier Not Confirmed</div>
                </div>
            </td>

            {{-- Card 2: Pending (Ordered/Partial) + Value --}}
            <td width="33%">
                <div class="stat-box stat-blue">
                    <div class="stat-label label-blue">Pending Arrival</div>
                    <div class="stat-value value-blue">
                        {{ $purchaseOrders->whereIn('status', ['ordered', 'partial'])->count() }}
                    </div>
                    <div class="stat-sub sub-blue">
                        Value: {{ number_format($purchaseOrders->whereIn('status', ['ordered', 'partial'])->sum('total_amount')) }}
                    </div>
                </div>
            </td>

            {{-- Card 3: Completed --}}
            <td width="33%">
                <div class="stat-box stat-green">
                    <div class="stat-label label-green">Completed</div>
                    <div class="stat-value value-green">
                        {{ $purchaseOrders->where('status', 'received')->count() }}
                    </div>
                    <div class="stat-sub sub-green">Fully Received</div>
                </div>
            </td>
        </tr>
    </table>

    <table class="data-table">
        <thead>
            <tr>
                <th width="12%">Order Date</th>
                <th width="15%">PO Number</th>
                <th width="10%">Status</th>
                <th width="20%">Supplier</th>
                <th width="15%">Destination Branch</th>
                <th width="13%">Requested By</th>
                <th width="15%" class="text-right">Total Amount</th>
            </tr>
        </thead>
        <tbody>
            @foreach($purchaseOrders as $po)
                <tr>
                    <td>{{ $po->order_date ? $po->order_date->format('d M Y') : '-' }}</td>
                    <td class="ref-cell">{{ $po->po_number }}</td>
                    <td>
                        @php $status = $po->status; @endphp
                        @if($status === 'ordered') <span class="status-ordered">ORDERED</span>
                        @elseif($status === 'pending_approval') <span class="status-pending">PENDING APPROVAL</span>
                        @elseif($status === 'partial') <span class="status-partial">PART RECEIVED</span>
                        @elseif($status === 'received') <span class="status-received">RECEIVED</span>
                        @elseif($status === 'cancelled') <span class="status-cancelled">CANCELLED</span>
                        @else <span class="status-draft">{{ $status === 'draft' ? 'AWAITING CONFIRMATION' : strtoupper($status) }}</span> @endif
                    </td>
                    <td>{{ $po->supplier->name ?? 'N/A' }}</td>
                    <td>{{ $po->branch->name ?? 'N/A' }}</td>
                    <td>{{ $po->requestedBy->name ?? 'System' }}</td>
                    <td class="amt-cell">{{ number_format($po->total_amount, 2) }}</td>
                </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr>
                <td colspan="6" class="text-right font-bold" style="padding: 8px;">TOTAL VALUE</td>
                <td class="amt-cell total-value-cell">
                    {{ number_format($purchaseOrders->sum('total_amount'), 2) }}
                </td>
            </tr>
        </tfoot>
    </table>

    <div class="report-note">
        <em>Note: All currency values are in KES unless otherwise stated.</em>
    </div>
</x-pdf-layout>
