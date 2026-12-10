<x-pdf-layout doc-title="Branch Profile" :doc-ref="$branch->code" :branch="$branch">
    <div class="section-title">Branch Identity</div>
    <table class="info-table">
        <tr>
            <th>Branch Name</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $branch->name }}</td>
        </tr>
        <tr>
            <th>Branch Code</th>
            <td class="code-highlight">{{ $branch->code }}</td>
        </tr>
        <tr>
            <th>System ID</th>
            <td>#{{ $branch->id }}</td>
        </tr>
        <tr>
            <th>Type / Category</th>
            <td>{{ $branch->type ? ucfirst($branch->type) : 'General Retail' }}</td>
        </tr>
    </table>

    <div class="section-title">Contact Information</div>
    <table class="info-table">
        <tr>
            <th>Phone Number</th>
            <td>{{ $branch->phone ?? '—' }}</td>
        </tr>
        <tr>
            <th>Email Address</th>
            <td>{{ $branch->email ?? '—' }}</td>
        </tr>
        <tr>
            <th>Town / City</th>
            <td>{{ $branch->town ?? '—' }}</td>
        </tr>
        <tr>
            <th>Physical Address</th>
            <td>{!! nl2br(e($branch->address ?: 'No address provided')) !!}</td>
        </tr>
    </table>

    <div class="section-title">Location Abilities</div>
    <table class="info-table">
        <tr>
            <th>Receives supplier deliveries</th>
            <td>{{ $branch->receives_supplier_deliveries ? 'Yes' : 'No' }}</td>
        </tr>
        <tr>
            <th>Sells to customers</th>
            <td>{{ $branch->sells_to_customers ? 'Yes — POS, invoices and quotations' : 'No' }}</td>
        </tr>
        <tr>
            <th>Holds stock</th>
            <td>{{ $branch->holds_stock ? 'Yes — stock, transfers and adjustments' : 'No' }}</td>
        </tr>
        <tr>
            <th>Warehouse machinery</th>
            <td>
                {{ \App\Models\Branch::warehousePackLabels()[$branch->warehouse_pack ?? 'none'] ?? 'None' }}
                @if(($branch->warehouse_pack ?? 'none') !== 'none')
                    <span style="color:#777; font-size:8px;">({{ implode(', ', array_intersect_key(\App\Models\Branch::warehouseFeatureLabels(), array_filter($branch->warehouse_features ?? []))) }})</span>
                @endif
            </td>
        </tr>
    </table>

    <div class="section-title">System Metadata</div>
    <table class="info-table">
        <tr>
            <th>Created On</th>
            <td>{{ $branch->created_at ? $branch->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $branch->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $branch->updated_at ? $branch->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $branch->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
