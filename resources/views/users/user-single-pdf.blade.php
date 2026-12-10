@php
    $roleLabel = optional($user->role)->label ?? optional($user->role)->name ?? '—';
@endphp

<x-pdf-layout doc-title="User Profile" :doc-ref="'System ID: #' . ($user->id ?? '—')">
    <div class="section-title">User Identity</div>
    <table class="info-table">
        <tr>
            <th>Full Name</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $user->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>System ID</th>
            <td>#{{ $user->id ?? '—' }}</td>
        </tr>
        <tr>
            <th>Email Address</th>
            <td>{{ $user->email ?? '—' }}</td>
        </tr>
        <tr>
            <th>Account Status</th>
            <td>
                @if($user->is_active ?? true)
                    <span class="status-badge-active">ACTIVE</span>
                @else
                    <span class="status-badge-inactive">INACTIVE</span>
                @endif
            </td>
        </tr>
    </table>

    <div class="section-title">Access & Assignment</div>
    <table class="info-table">
        <tr>
            <th>Role</th>
            <td>{{ $roleLabel }}</td>
        </tr>
        <tr>
            <th>Assigned Branch</th>
            <td>{{ optional($user->branch)->name ?? 'Head Office' }}</td>
        </tr>
        <tr>
            <th>Email Verified</th>
            <td>{{ $user->email_verified_at ? $user->email_verified_at->format('d F Y') : 'Not verified' }}</td>
        </tr>
    </table>

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Registered On</th>
            <td>{{ $user->created_at ? $user->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $user->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $user->updated_at ? $user->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $user->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
