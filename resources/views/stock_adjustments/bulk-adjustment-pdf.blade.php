<x-pdf-layout doc-title="Audit Trail Log" :doc-ref="'AUDIT-' . now()->timestamp" footer-note="CONFIDENTIAL AUDIT DOCUMENT" :show-meta="true">
    <x-slot:styles>
        .type-in { color: #15803d; font-weight: bold; }
        .type-out { color: #b91c1c; font-weight: bold; }
        .stock-change { font-family: monospace; font-size: 8px; color: #555; }
        .arrow { font-size: 10px; color: #999; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="12%">Date / Time</th>
                <th width="15%">Branch</th>
                <th width="20%">Product</th>
                <th width="5%">Type</th>
                <th width="12%">Reason</th>
                <th width="8%" style="text-align: right;">Qty</th>
                <th width="13%" style="text-align: center;">Stock Impact</th>
                <th width="15%">User</th>
            </tr>
        </thead>
        <tbody>
            @foreach($adjustments as $adj)
                <tr>
                    <td>{{ $adj->created_at?->format('d M Y, H:i') ?? '—' }}</td>
                    <td>{{ $adj->branch->name ?? '—' }}</td>
                    <td>
                        <strong>{{ $adj->product->name ?? '—' }}</strong><br>
                        <span style="font-size:8px; color:#666;">{{ $adj->product->sku ?? '' }}</span>
                    </td>
                    <td>
                        @if($adj->type === 'in')
                            <span class="type-in">IN (+)</span>
                        @else
                            <span class="type-out">OUT (-)</span>
                        @endif
                    </td>
                    <td>{{ $adj->adjustmentReason->name ?? '—' }}</td>

                    <td align="right" style="font-weight: bold;">
                        {{ number_format($adj->quantity) }}
                    </td>

                    <td align="center" class="stock-change">
                        {{ number_format($adj->old_stock) }}
                        <span class="arrow">&rarr;</span>
                        <strong>{{ number_format($adj->new_stock) }}</strong>
                    </td>

                    <td>{{ $adj->user->name ?? 'System' }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Records:</strong> {{ count($adjustments) }}
    </div>
</x-pdf-layout>
