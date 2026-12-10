@php
    $roleCount = method_exists($permission, 'roles') ? $permission->roles()->count() : null;
@endphp

<x-pdf-layout doc-title="Permission Profile" :doc-ref="'System ID: #' . ($permission->id ?? '—')">
    <div class="section-title">Permission Identity</div>
    <table class="info-table">
        <tr>
            <th>Permission Label</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $permission->label ?? $permission->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>System Name</th>
            <td class="code-highlight">{{ $permission->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>Module</th>
            <td>{{ $permission->module ?? '—' }}</td>
        </tr>
        <tr>
            <th>Guard</th>
            <td>{{ $permission->guard_name ?? 'web' }}</td>
        </tr>
        <tr>
            <th>Account Status</th>
            <td>
                @if($permission->is_active ?? true)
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
            <th>Roles Using It</th>
            <td>{{ $roleCount !== null ? number_format($roleCount) : '—' }}</td>
        </tr>
        <tr>
            <th>Description</th>
            <td>{!! nl2br(e($permission->description ?? 'No description provided')) !!}</td>
        </tr>
    </table>

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Created On</th>
            <td>{{ $permission->created_at ? $permission->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $permission->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $permission->updated_at ? $permission->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $permission->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
