<x-pdf-layout doc-title="Quotations Register" :doc-ref="'QT-REG-' . now()->timestamp">
    <x-slot:styles>
        .ref-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .amount-cell { text-align: right; font-family: monospace; font-weight: bold; }
        .total-row { font-weight: bold; background-color: #eee !important; border-top: 2px solid #047857; }

        /* STATUS COLORS */
        .status-sent { color: #1e40af; font-weight: bold; }
        .status-accepted { color: #15803d; font-weight: bold; }
        .status-rejected { color: #dc2626; font-weight: bold; }
        .status-expired { color: #b45309; font-weight: bold; }
        .status-draft { color: #6b7280; font-style: italic; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="10%">Date</th>
                <th width="12%">Quote #</th>
                <th width="20%">Customer</th>
                <th width="15%">Branch</th>
                <th width="5%" class="text-right">Items</th>
                <th width="12%">Valid Until</th>
                <th width="14%" class="text-right">Total Amount</th>
                <th width="12%">Status</th>
            </tr>
        </thead>
        <tbody>
            @foreach($quotations as $quote)
                <tr>
                    <td>{{ $quote->quotation_date->format('d M Y') }}</td>
                    <td class="ref-cell">{{ $quote->quotation_number }}</td>
                    <td>{{ $quote->customer->name ?? 'Unknown Customer' }}</td>
                    <td>{{ $quote->branch->name ?? '-' }}</td>
                    <td align="right">{{ $quote->items_count }}</td>
                    <td>{{ $quote->valid_until ? $quote->valid_until->format('d M Y') : '-' }}</td>
                    <td class="amount-cell">{{ number_format($quote->total_amount, 2) }}</td>
                    <td>
                        @php $status = strtolower($quote->status); @endphp
                        @if($status === 'accepted') <span class="status-accepted">ACCEPTED</span>
                        @elseif($status === 'sent') <span class="status-sent">SENT</span>
                        @elseif($status === 'rejected') <span class="status-rejected">REJECTED</span>
                        @elseif($status === 'expired') <span class="status-expired">EXPIRED</span>
                        @else <span class="status-draft">{{ strtoupper($status) }}</span> @endif
                    </td>
                </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="6" align="right">TOTAL POTENTIAL VALUE:</td>
                <td class="amount-cell">{{ number_format($quotations->sum('total_amount'), 2) }}</td>
                <td></td>
            </tr>
        </tfoot>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Records:</strong> {{ $quotations->count() }} &nbsp;|&nbsp;
        <strong>Avg Quote Value:</strong> {{ $quotations->count() > 0 ? number_format($quotations->avg('total_amount'), 2) : '0.00' }}
    </div>
</x-pdf-layout>
