<x-pdf-layout doc-title="Supplier Master List" :doc-ref="'SUP-EXP-' . now()->timestamp">
    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="20%">Supplier Name</th>
                <th width="15%">Contact Person</th>
                <th width="15%">Email</th>
                <th width="10%">Phone</th>
                <th width="20%">Address</th>
                <th width="5%">Active</th>
                <th width="10%">Registered</th>
            </tr>
        </thead>
        <tbody>
            @foreach($suppliers as $supplier)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td class="font-bold">{{ $supplier->name ?? '—' }}</td>
                    <td>{{ $supplier->contact_person ?? '—' }}</td>
                    <td>{{ $supplier->email ?? '—' }}</td>
                    <td>{{ $supplier->phone ?? '—' }}</td>
                    <td>{{ \Illuminate\Support\Str::limit($supplier->address ?? '—', 40) }}</td>
                    <td>
                        @if($supplier->is_active)
                            <span class="status-active">Yes</span>
                        @else
                            <span class="status-inactive">No</span>
                        @endif
                    </td>
                    <td>{{ $supplier->created_at ? $supplier->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Suppliers Listed:</strong> {{ count($suppliers) }}
    </div>
</x-pdf-layout>
