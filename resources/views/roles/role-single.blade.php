@php
    $permissionNames = collect();
    if (method_exists($role, 'permissions')) {
        $permissionNames = $role->permissions->pluck('name')->filter()->values();
    }
    $userCount = method_exists($role, 'users') ? $role->users()->count() : null;
@endphp

<x-pdf-layout doc-title="Role Profile" :doc-ref="'System ID: #' . ($role->id ?? '—')">
    <div class="section-title">Role Identity</div>
    <table class="info-table">
        <tr>
            <th>Role Label</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $role->label ?? $role->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>System Name</th>
            <td class="code-highlight">{{ $role->name ?? '—' }}</td>
        </tr>
        <tr>
            <th>Guard</th>
            <td>{{ $role->guard_name ?? 'web' }}</td>
        </tr>
        <tr>
            <th>Account Status</th>
            <td>
                @if($role->is_active ?? true)
                    <span class="status-badge-active">ACTIVE</span>
                @else
                    <span class="status-badge-inactive">INACTIVE</span>
                @endif
            </td>
        </tr>
    </table>

    <div class="section-title">Access Scope</div>
    <table class="info-table">
        <tr>
            <th>All Branch Access</th>
            <td>{{ ($role->all_branch_access ?? false) ? 'Yes — unrestricted across branches' : 'No — restricted to assigned branch' }}</td>
        </tr>
        <tr>
            <th>Assigned Users</th>
            <td>{{ $userCount !== null ? number_format($userCount) : '—' }}</td>
        </tr>
        <tr>
            <th>Description</th>
            <td>{!! nl2br(e($role->description ?? 'No description provided')) !!}</td>
        </tr>
    </table>

    <div class="section-title">Granted Permissions</div>
    @if($permissionNames->isEmpty())
        <div class="empty">No permissions attached to this role.</div>
    @else
        <table class="data-table">
            <thead>
                <tr>
                    <th width="6%">#</th>
                    <th>Permission</th>
                </tr>
            </thead>
            <tbody>
                @foreach($permissionNames as $permissionName)
                    <tr>
                        <td align="center">{{ $loop->iteration }}</td>
                        <td class="code-cell">{{ $permissionName }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Created On</th>
            <td>{{ $role->created_at ? $role->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $role->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $role->updated_at ? $role->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $role->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
