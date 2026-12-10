<x-pdf-layout doc-title="Invoices Register" :doc-ref="'INV-REG-' . now()->timestamp">
    <x-slot:styles>
        .ref-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .amount-cell { text-align: right; font-family: monospace; }
        .total-row { font-weight: bold; background-color: #eee !important; border-top: 2px solid #047857; }

        /* STATUS COLORS */
        .status-paid { color: #15803d; font-weight: bold; }
        .status-partial { color: #ca8a04; font-weight: bold; }
        .status-unpaid { color: #dc2626; font-weight: bold; }
        .status-void { color: #6b7280; text-decoration: line-through; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="10%">Date</th>
                <th width="12%">Invoice #</th>
                <th width="20%">Customer</th>
                <th width="15%">Branch</th>
                <th width="5%" class="text-right">Items</th>
                <th width="12%" class="text-right">Total</th>
                <th width="12%" class="text-right">Paid</th>
                <th width="14%">Status</th>
            </tr>
        </thead>
        <tbody>
            @foreach($invoices as $inv)
                <tr>
                    <td>{{ $inv->invoice_date->format('d M Y') }}</td>
                    <td class="ref-cell">{{ $inv->invoice_number }}</td>
                    <td>{{ $inv->customer->name ?? 'Walk-in Customer' }}</td>
                    <td>{{ $inv->branch->name ?? '-' }}</td>
                    <td align="right">{{ $inv->items_count }}</td>
                    <td class="amount-cell">{{ number_format($inv->total_amount, 2) }}</td>
                    <td class="amount-cell">{{ number_format($inv->paid_amount, 2) }}</td>
                    <td>
                        @php $status = strtolower($inv->status); @endphp
                        @if($status === 'paid') <span class="status-paid">PAID</span>
                        @elseif($status === 'partial') <span class="status-partial">PARTIAL</span>
                        @elseif($status === 'unpaid') <span class="status-unpaid">UNPAID</span>
                        @elseif($status === 'void') <span class="status-void">VOID</span>
                        @else {{ strtoupper($status) }} @endif
                    </td>
                </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="5" align="right">TOTALS:</td>
                <td class="amount-cell">{{ number_format($invoices->sum('total_amount'), 2) }}</td>
                <td class="amount-cell">{{ number_format($invoices->sum('paid_amount'), 2) }}</td>
                <td></td>
            </tr>
        </tfoot>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777;">
        <strong>Total Records:</strong> {{ $invoices->count() }} &nbsp;|&nbsp;
        <strong>Outstanding Balance:</strong> {{ number_format($invoices->sum('total_amount') - $invoices->sum('paid_amount'), 2) }}
    </div>
</x-pdf-layout>
