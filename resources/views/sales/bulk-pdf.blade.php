<x-pdf-layout doc-title="Sales Register" :doc-ref="'SL-REG-' . now()->timestamp">
    <x-slot:styles>
        .ref-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .amount-cell { text-align: right; font-family: monospace; font-weight: bold; }
        .total-row { font-weight: bold; background-color: #eee !important; border-top: 2px solid #047857; }

        /* STATUS COLORS */
        .status-paid { color: #15803d; font-weight: bold; }
        .status-partial { color: #ca8a04; font-weight: bold; }
        .status-unpaid { color: #dc2626; font-weight: bold; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="10%">Date</th>
                <th width="12%">Reference</th>
                <th width="12%">Branch</th>
                <th width="15%">Customer</th>
                <th width="12%">Cashier / User</th>
                <th width="8%">Source</th>
                <th width="12%" class="text-right">Total</th>
                <th width="12%" class="text-right">Paid</th>
                <th width="7%">Status</th>
            </tr>
        </thead>
        <tbody>
            @foreach($sales as $sale)
                <tr>
                    <td>{{ $sale->created_at?->format('d M Y') ?? '-' }}</td>
                    <td class="ref-cell">{{ $sale->reference_no }}</td>
                    <td>{{ $sale->branch->name ?? '-' }}</td>
                    <td>{{ $sale->customer->name ?? 'Walk-in' }}</td>
                    <td>{{ $sale->user->name ?? 'System' }}</td>
                    <td style="font-size: 8px;">
                        @if(str_contains((string) $sale->source_type, 'Pos')) POS
                        @elseif(str_contains((string) $sale->source_type, 'Invoice')) INV
                        @else SALE @endif
                    </td>
                    <td class="amount-cell">{{ number_format($sale->total_amount, 2) }}</td>
                    <td class="amount-cell">{{ number_format($sale->paid_amount ?? 0, 2) }}</td>
                    <td>
                        @if($sale->payment_status === 'paid') <span class="status-paid">PAID</span>
                        @elseif($sale->payment_status === 'partial') <span class="status-partial">PART</span>
                        @else <span class="status-unpaid">UNPD</span> @endif
                    </td>
                </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="6" align="right">TOTALS:</td>
                <td class="amount-cell">{{ number_format($sales->sum('total_amount'), 2) }}</td>
                <td class="amount-cell">{{ number_format((float) $sales->sum('paid_amount'), 2) }}</td>
                <td></td>
            </tr>
        </tfoot>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777;">
        <strong>Total Transactions:</strong> {{ $sales->count() }}
    </div>
</x-pdf-layout>
