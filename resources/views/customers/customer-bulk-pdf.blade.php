<x-pdf-layout doc-title="Customer Master List" :doc-ref="'CUST-EXP-' . now()->timestamp">
    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="20%">Customer Name</th>
                <th width="15%">Contact Number</th>
                <th width="20%">Email Address</th>
                <th width="15%" class="text-right">Credit Limit</th>
                <th width="15%" class="text-right">Loyalty Points</th>
                <th width="10%">Registered</th>
            </tr>
        </thead>
        <tbody>
            @foreach($customers as $customer)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td class="font-bold">{{ $customer->name ?? '—' }}</td>
                    <td>{{ $customer->number ?? '—' }}</td>
                    <td>{{ $customer->email ?? '—' }}</td>
                    <td class="credit-cell text-right">
                        KSH {{ number_format($customer->credit_limit ?? 0.00, 2) }}
                    </td>
                    <td class="credit-cell text-right">
                        {{ number_format($customer->loyalty_points ?? 0, 0) }}
                    </td>
                    <td>{{ $customer->created_at ? $customer->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Customers Listed:</strong> {{ count($customers) }}
    </div>
</x-pdf-layout>
