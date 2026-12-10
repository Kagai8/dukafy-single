<x-pdf-layout doc-title="Permission Master List" :doc-ref="'PRM-EXP-' . now()->timestamp">
    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="16%">Module</th>
                <th width="20%">Label</th>
                <th width="20%">System Name</th>
                <th width="25%">Description</th>
                <th width="7%">Active</th>
                <th width="7%">Created</th>
            </tr>
        </thead>
        <tbody>
            @forelse($permissions as $permission)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td class="font-bold uppercase">{{ $permission->module ?? '—' }}</td>
                    <td>{{ $permission->label ?? '—' }}</td>
                    <td class="code-cell">{{ $permission->name ?? '—' }}</td>
                    <td>{{ \Illuminate\Support\Str::limit($permission->description ?? '—', 60) }}</td>
                    <td>
                        @if($permission->is_active ?? true)
                            <span class="status-active">Yes</span>
                        @else
                            <span class="status-inactive">No</span>
                        @endif
                    </td>
                    <td>{{ $permission->created_at ? $permission->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="empty">No permissions selected for export.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Permissions Listed:</strong> {{ count($permissions) }}
    </div>
</x-pdf-layout>
