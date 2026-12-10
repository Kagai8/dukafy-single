<x-pdf-layout doc-title="Branches Master List" :doc-ref="'BR-EXP-' . now()->timestamp">
    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="16%">Branch Name</th>
                <th width="8%">Code</th>
                <th width="9%">Town</th>
                <th width="11%">Abilities</th>
                <th width="9%">Machinery</th>
                <th width="10%">Phone</th>
                <th width="13%">Email</th>
                <th width="15%">Address</th>
                <th width="8%">Created On</th>
            </tr>
        </thead>
        <tbody>
            @foreach($branches as $branch)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td class="font-bold">{{ $branch->name ?? '—' }}</td>
                    <td class="code-cell">{{ $branch->code ?? '—' }}</td>
                    <td>{{ $branch->town ?? '—' }}</td>
                    <td>{{ implode(' + ', array_filter([$branch->receives_supplier_deliveries ? 'Receives' : null, $branch->sells_to_customers ? 'Sells' : null, $branch->holds_stock ? 'Holds stock' : null])) ?: '—' }}</td>
                    <td>{{ \App\Models\Branch::warehousePackLabels()[$branch->warehouse_pack ?? 'none'] ?? 'None' }}</td>
                    <td>{{ $branch->phone ?? '—' }}</td>
                    <td>{{ $branch->email ?? '—' }}</td>
                    <td>{{ \Illuminate\Support\Str::limit($branch->address ?: '—', 40) }}</td>
                    <td>{{ $branch->created_at ? $branch->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Branches Listed:</strong> {{ count($branches) }}
    </div>
</x-pdf-layout>
