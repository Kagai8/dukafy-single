@php
    $reason = $adjustmentreason ?? null;
    $usageCount = null;
    if ($reason && method_exists($reason, 'stockAdjustments')) {
        $usageCount = $reason->stockAdjustments()->count();
    }
@endphp

<x-pdf-layout doc-title="Adjustment Reason Profile" :doc-ref="'System ID: #' . ($reason->id ?? '—')">
    <div class="section-title">Reason Identity</div>
    <table class="info-table">
        <tr>
            <th>Reason Name</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $reason->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>System Slug</th>
            <td class="code-highlight">{{ $reason->slug ?? '—' }}</td>
        </tr>
        <tr>
            <th>Account Status</th>
            <td>
                @if($reason->is_active ?? true)
                    <span class="status-badge-active">ACTIVE</span>
                @else
                    <span class="status-badge-inactive">INACTIVE</span>
                @endif
            </td>
        </tr>
    </table>

    <div class="section-title">Usage</div>
    <table class="info-table">
        <tr>
            <th>Adjustments Recorded</th>
            <td>{{ $usageCount !== null ? number_format($usageCount) : '—' }}</td>
        </tr>
        <tr>
            <th>Description</th>
            <td>{!! nl2br(e($reason->description ?? 'No description provided')) !!}</td>
        </tr>
    </table>

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Created On</th>
            <td>{{ $reason->created_at ? $reason->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $reason->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $reason->updated_at ? $reason->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $reason->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
