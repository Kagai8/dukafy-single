<x-pdf-layout doc-title="Adjustments Report" :doc-ref="'ADJ-EXP-' . now()->timestamp" :show-meta="true">
    <x-slot:styles>
        .st-approved { color: #15803d; font-weight: bold; }
        .st-rejected { color: #991b1b; font-weight: bold; }
        .st-pending { color: #b45309; font-weight: bold; }
        .st-draft { color: #4b5563; font-style: italic; }
        .qty-in { color: #15803d; font-weight: bold; }
        .qty-out { color: #b91c1c; font-weight: bold; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="4%">#</th>
                <th width="6%">Type</th>
                <th width="12%">Branch</th>
                <th width="20%">Product / SKU</th>
                <th width="8%" style="text-align: right;">Qty</th>
                <th width="12%">Reason</th>
                <th width="10%">Status</th>
                <th width="12%">Requested By</th>
                <th width="10%">Date</th>
                <th width="6%">ID</th>
            </tr>
        </thead>
        <tbody>
            @foreach($requests as $req)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td>
                        @if($req->type === 'in')
                            <span class="qty-in">IN (+)</span>
                        @else
                            <span class="qty-out">OUT (-)</span>
                        @endif
                    </td>
                    <td>{{ $req->branch->name ?? '—' }}</td>
                    <td>
                        <strong>{{ $req->product->name ?? '—' }}</strong><br>
                        <span style="color:#666; font-size:8px;">{{ $req->product->sku ?? '' }}</span>
                    </td>
                    <td align="right" style="font-family: monospace; font-weight: bold;">
                        {{ number_format($req->quantity) }}
                    </td>
                    <td>{{ $req->reason->name ?? '—' }}</td>
                    <td>
                        @if($req->status === 'approved')
                            <span class="st-approved">Approved</span>
                        @elseif($req->status === 'rejected')
                            <span class="st-rejected">Rejected</span>
                        @elseif($req->status === 'draft')
                            <span class="st-draft">Draft</span>
                        @else
                            <span class="st-pending">Pending</span>
                        @endif
                    </td>
                    <td>{{ $req->requester->name ?? 'System' }}</td>
                    <td>{{ $req->created_at?->format('d M Y') ?? '—' }}</td>
                    <td align="center" style="font-size:8px; color:#777;">#{{ $req->id }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Records:</strong> {{ count($requests) }}
    </div>
</x-pdf-layout>
