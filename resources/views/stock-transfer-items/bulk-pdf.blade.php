<x-pdf-layout doc-title="Stock Movement Report" :doc-ref="'MOVEMENT-' . now()->timestamp" :show-meta="true">
    <x-slot:styles>
        .ref-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .status-sent { color: #1e40af; font-weight: bold; }
        .status-received { color: #15803d; font-weight: bold; }
        .status-draft { color: #6b7280; font-style: italic; }
        .qty-cell { font-weight: bold; color: #047857; }
    </x-slot:styles>

    <div style="font-size: 9px; color: #555; margin-bottom: 8px;">
        <strong>Period:</strong>
        @if(isset($date_from) || isset($date_to))
            {{ $date_from ?? 'Start' }} to {{ $date_to ?? 'Now' }}
        @else
            All Time
        @endif
    </div>

    <table class="data-table">
        <thead>
            <tr>
                <th width="10%">Date</th>
                <th width="12%">Transfer Ref</th>
                <th width="8%">Status</th>
                <th width="20%">Product Name</th>
                <th width="10%">SKU</th>
                <th width="15%">From Branch</th>
                <th width="15%">To Branch</th>
                <th width="10%" style="text-align: right;">Qty</th>
            </tr>
        </thead>
        <tbody>
            @foreach($items as $item)
                <tr>
                    <td>{{ optional($item->stockTransfer->transfer_date)->format('d M Y') }}</td>
                    <td class="ref-cell">{{ $item->stockTransfer->reference ?? '-' }}</td>
                    <td>
                        @php $status = $item->stockTransfer->status ?? 'draft'; @endphp
                        @if($status === 'sent')
                            <span class="status-sent">SENT</span>
                        @elseif($status === 'received')
                            <span class="status-received">RCVD</span>
                        @else
                            <span class="status-draft">{{ strtoupper(substr($status, 0, 4)) }}</span>
                        @endif
                    </td>
                    <td>{{ $item->product->name ?? 'N/A' }}</td>
                    <td>{{ $item->product->sku ?? '-' }}</td>
                    <td>{{ $item->stockTransfer->sourceBranch->name ?? '-' }}</td>
                    <td>{{ $item->stockTransfer->destinationBranch->name ?? '-' }}</td>
                    <td align="right" class="qty-cell">{{ $item->quantity }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Items Moved:</strong> {{ number_format($items->sum('quantity')) }} &nbsp;|&nbsp; <strong>Total Records:</strong> {{ $items->count() }}
    </div>
</x-pdf-layout>
