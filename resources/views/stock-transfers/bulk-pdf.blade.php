<x-pdf-layout doc-title="Stock Transfers Register" :doc-ref="'TRF-EXP-' . now()->timestamp">
    <x-slot:styles>
        .ref-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .status-initiated { color: #854d0e; font-weight: bold; }
        .status-accepted { color: #075985; font-weight: bold; }
        .status-sent { color: #1e40af; font-weight: bold; }
        .status-received { color: #15803d; font-weight: bold; }
        .status-draft { color: #6b7280; font-style: italic; }
        .status-cancelled { color: #b91c1c; font-weight: bold; }
        .status-denied { color: #b91c1c; font-weight: bold; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="11%">Date</th>
                <th width="14%">Reference</th>
                <th width="10%">Status</th>
                <th width="18%">From Branch</th>
                <th width="18%">To Branch</th>
                <th width="8%" class="text-center">Items</th>
                <th width="16%">Prepared By</th>
            </tr>
        </thead>
        <tbody>
            @forelse($transfers as $transfer)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td>{{ $transfer->transfer_date?->format('d M Y') ?? '—' }}</td>
                    <td class="ref-cell">{{ $transfer->reference ?? '—' }}</td>
                    <td>
                        @php $status = $transfer->status ?? 'draft'; @endphp
                        @if($status === 'sent')
                            <span class="status-sent">ON THE ROAD</span>
                        @elseif($status === 'accepted')
                            <span class="status-accepted">READY</span>
                        @elseif($status === 'initiated')
                            <span class="status-initiated">PENDING</span>
                        @elseif($status === 'received')
                            <span class="status-received">RECEIVED</span>
                        @elseif(in_array($status, ['cancelled', 'denied', 'rejected']))
                            <span class="status-cancelled">{{ strtoupper($status) }}</span>
                        @else
                            <span class="status-draft">{{ strtoupper($status) }}</span>
                        @endif
                    </td>
                    <td>{{ $transfer->sourceBranch->name ?? '—' }}</td>
                    <td>{{ $transfer->destinationBranch->name ?? '—' }}</td>
                    <td align="center">{{ $transfer->items_count ?? $transfer->items->count() }}</td>
                    <td>{{ $transfer->user->name ?? '—' }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="8" class="empty">No stock transfers found for this export.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Transfers:</strong> {{ $transfers->count() }}
        &nbsp;|&nbsp;
        <strong>Total Items Moved:</strong> {{ $transfers->sum(fn ($t) => $t->items_count ?? $t->items->count()) }}
    </div>
</x-pdf-layout>
