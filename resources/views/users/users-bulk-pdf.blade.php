<x-pdf-layout doc-title="User Master List" :doc-ref="'USR-EXP-' . now()->timestamp">
    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="22%">Full Name</th>
                <th width="24%">Email</th>
                <th width="18%">Role</th>
                <th width="16%">Branch</th>
                <th width="7%">Active</th>
                <th width="8%">Registered</th>
            </tr>
        </thead>
        <tbody>
            @forelse($users as $user)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td class="font-bold">{{ $user->name ?? '—' }}</td>
                    <td>{{ $user->email ?? '—' }}</td>
                    <td>{{ optional($user->role)->label ?? optional($user->role)->name ?? '—' }}</td>
                    <td>{{ optional($user->branch)->name ?? '—' }}</td>
                    <td>
                        @if($user->is_active ?? true)
                            <span class="status-active">Yes</span>
                        @else
                            <span class="status-inactive">No</span>
                        @endif
                    </td>
                    <td>{{ $user->created_at ? $user->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="empty">No users selected for export.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Users Listed:</strong> {{ count($users) }}
    </div>
</x-pdf-layout>
