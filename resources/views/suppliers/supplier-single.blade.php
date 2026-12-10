<x-pdf-layout doc-title="Supplier Profile" :doc-ref="'System ID: #' . $supplier->id">
    <div class="section-title">Supplier Identity</div>
    <table class="info-table">
        <tr>
            <th>Supplier Name</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $supplier->name }}</td>
        </tr>
        <tr>
            <th>System Slug</th>
            <td class="code-highlight">{{ $supplier->slug ?? '—' }}</td>
        </tr>
        <tr>
            <th>Account Status</th>
            <td>
                @if($supplier->is_active)
                    <span class="status-badge-active">ACTIVE</span>
                @else
                    <span class="status-badge-inactive">INACTIVE</span>
                @endif
            </td>
        </tr>
    </table>

    <div class="section-title">Contact Information</div>
    <table class="info-table">
        <tr>
            <th>Contact Person</th>
            <td>{{ $supplier->contact_person ?? '—' }}</td>
        </tr>
        <tr>
            <th>Email Address</th>
            <td>{{ $supplier->email ?? '—' }}</td>
        </tr>
        <tr>
            <th>Phone Number</th>
            <td>{{ $supplier->phone ?? '—' }}</td>
        </tr>
        <tr>
            <th>Physical Address</th>
            <td>{!! nl2br(e($supplier->address ?? 'No address provided')) !!}</td>
        </tr>
    </table>

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Registered On</th>
            <td>{{ $supplier->created_at ? $supplier->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $supplier->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $supplier->updated_at ? $supplier->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $supplier->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
