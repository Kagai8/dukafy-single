@php
    $qty = (float) ($adjustment->quantity ?? 0);
    $isIn = ($adjustment->type ?? '') === 'in';
@endphp

<x-pdf-layout
    doc-title="Stock Adjustment Record"
    :doc-ref="'System ID: #' . ($adjustment->id ?? '—')"
    :branch="optional($adjustment->branch)"
    footer-note="CONFIDENTIAL AUDIT DOCUMENT">
    <div class="section-title">Adjustment Summary</div>
    <table class="info-table">
        <tr>
            <th>Adjustment Type</th>
            <td style="font-size: 12px; font-weight: bold;">
                @if($isIn)
                    <span class="text-green">STOCK IN (+)</span>
                @else
                    <span class="text-red">STOCK OUT (-)</span>
                @endif
            </td>
        </tr>
        <tr>
            <th>Recorded On</th>
            <td>{{ $adjustment->created_at ? $adjustment->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $adjustment->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Reason</th>
            <td>{{ optional($adjustment->adjustmentReason)->name ?? optional($adjustment->reason)->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>Adjusted By</th>
            <td>{{ optional($adjustment->user)->name ?? 'System' }}</td>
        </tr>
    </table>

    <div class="section-title">Item & Location</div>
    <table class="info-table">
        <tr>
            <th>Product</th>
            <td class="font-bold">{{ optional($adjustment->product)->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>SKU</th>
            <td class="code-highlight">{{ optional($adjustment->product)->sku ?? '—' }}</td>
        </tr>
        <tr>
            <th>Branch</th>
            <td>{{ optional($adjustment->branch)->name ?? '—' }}</td>
        </tr>
    </table>

    <div class="section-title">Stock Impact</div>
    <table class="info-table">
        <tr>
            <th>Stock Before</th>
            <td class="amount">{{ number_format((float) ($adjustment->old_stock ?? 0), 2) }}</td>
        </tr>
        <tr>
            <th>Adjusted Quantity</th>
            <td class="amount {{ $isIn ? 'text-green' : 'text-red' }}">{{ $qty > 0 ? '+' : '' }}{{ number_format($qty, 2) }}</td>
        </tr>
        <tr>
            <th>Stock After</th>
            <td class="amount font-bold">{{ number_format((float) ($adjustment->new_stock ?? 0), 2) }}</td>
        </tr>
    </table>

    <div class="section-title">Audit Notes</div>
    <table class="info-table">
        <tr>
            <th>Notes</th>
            <td>{!! nl2br(e($adjustment->notes ?? 'No notes recorded.')) !!}</td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $adjustment->updated_at ? $adjustment->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $adjustment->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
