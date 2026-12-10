<x-pdf-layout doc-title="Role Master List" :doc-ref="'ROL-EXP-' . now()->timestamp">
    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="18%">Role Label</th>
                <th width="16%">System Name</th>
                <th width="25%">Description</th>
                <th width="10%">All Branches</th>
                <th width="8%">Active</th>
                <th width="10%">Created</th>
            </tr>
        </thead>
        <tbody>
            @forelse($roles as $role)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td class="font-bold">{{ $role->label ?? $role->name ?? '—' }}</td>
                    <td class="code-cell">{{ $role->name ?? '—' }}</td>
                    <td>{{ \Illuminate\Support\Str::limit($role->description ?? '—', 70) }}</td>
                    <td>{{ ($role->all_branch_access ?? false) ? 'Yes' : 'No' }}</td>
                    <td>
                        @if($role->is_active ?? true)
                            <span class="status-active">Yes</span>
                        @else
                            <span class="status-inactive">No</span>
                        @endif
                    </td>
                    <td>{{ $role->created_at ? $role->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="empty">No roles selected for export.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Roles Listed:</strong> {{ count($roles) }}
    </div>
</x-pdf-layout>
