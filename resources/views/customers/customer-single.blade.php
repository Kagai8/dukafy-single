<x-pdf-layout doc-title="Customer Profile" :doc-ref="'CUST-' . str_pad($customer->id, 5, '0', STR_PAD_LEFT)">
    <x-slot:styles>
        .credit-highlight {
            font-family: 'Courier New', monospace;
            font-weight: bold;
            color: #15803d;
            font-size: 11px;
        }
    </x-slot:styles>

    <div class="section-title">Customer Identity</div>
    <table class="info-table">
        <tr>
            <th>Customer Name</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $customer->name }}</td>
        </tr>
        <tr>
            <th>Account ID</th>
            <td class="code-highlight">CUST-{{ str_pad($customer->id, 5, '0', STR_PAD_LEFT) }}</td>
        </tr>
    </table>

    <div class="section-title">Contact Information</div>
    <table class="info-table">
        <tr>
            <th>Contact Number</th>
            <td>{{ $customer->number ?? '—' }}</td>
        </tr>
        <tr>
            <th>Email Address</th>
            <td>{{ $customer->email ?? '—' }}</td>
        </tr>
    </table>

    <div class="section-title">Financial Profile</div>
    <table class="info-table">
        <tr>
            <th>Credit Limit</th>
            <td class="credit-highlight">
                KSH {{ number_format($customer->credit_limit ?? 0.00, 2) }}
            </td>
        </tr>
        <tr>
            <th>Loyalty Points</th>
            <td class="credit-highlight">
                {{ number_format($customer->loyalty_points ?? 0, 0) }} Points
            </td>
        </tr>
        <tr>
            <th>Current Status</th>
            <td><span class="status-active">ACTIVE</span></td>
        </tr>
    </table>

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Registered On</th>
            <td>{{ $customer->created_at ? $customer->created_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $customer->created_at?->format('H:i:s') }})</span></td>
        </tr>
        <tr>
            <th>Last Profile Update</th>
            <td>{{ $customer->updated_at ? $customer->updated_at->format('d F Y') : '—' }} <span style="color:#777; font-size:8px;">({{ $customer->updated_at?->format('H:i:s') }})</span></td>
        </tr>
    </table>
</x-pdf-layout>
