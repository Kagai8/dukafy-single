<x-pdf-layout doc-title="Adjustment Reason Master List" :doc-ref="'RSN-EXP-' . now()->timestamp">
    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="28%">Reason Name</th>
                <th width="20%">System Slug</th>
                <th width="32%">Description</th>
                <th width="7%">Active</th>
                <th width="8%">Created</th>
            </tr>
        </thead>
        <tbody>
            @forelse($reasons as $reason)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td class="font-bold">{{ $reason->name ?? '—' }}</td>
                    <td class="code-cell">{{ $reason->slug ?? '—' }}</td>
                    <td>{{ \Illuminate\Support\Str::limit($reason->description ?? '—', 80) }}</td>
                    <td>
                        @if($reason->is_active ?? true)
                            <span class="status-active">Yes</span>
                        @else
                            <span class="status-inactive">No</span>
                        @endif
                    </td>
                    <td>{{ $reason->created_at ? $reason->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="6" class="empty">No adjustment reasons selected for export.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Reasons Listed:</strong> {{ count($reasons) }}
    </div>
</x-pdf-layout>
