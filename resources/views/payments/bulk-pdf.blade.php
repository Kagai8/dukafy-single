<x-pdf-layout doc-title="Payments Register">
    <x-slot:styles>
        /* STATS GRID (3 Columns) */
        .stats-table { width: 100%; margin-bottom: 15px; }
        .stat-card-cell { width: 33.33%; padding: 4px; vertical-align: top; }

        .stat-card { border: 1px solid #e5e7eb; background: #ffffff; padding: 10px; border-radius: 4px; }
        .stat-title { font-size: 8px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px; font-weight: bold; }
        .stat-value { font-size: 12px; font-weight: bold; color: #111; margin-top: 4px; }

        /* Highlight for Total Card */
        .card-highlight { background: #ecfdf5; border-color: #a7f3d0; }
        .title-highlight { color: #047857; }
        .value-highlight { color: #065f46; }

        .total-row { background: #eee; font-weight: bold; }
        .total-cell { color: #047857; border-top: 2px solid #047857; }
    </x-slot:styles>

    @php
        $grandTotal = $payments->sum('amount');

        // Group totals by method (sorted by highest amount)
        $methodStats = $payments->groupBy('method')
            ->map(fn($row) => $row->sum('amount'))
            ->sortDesc();

        // Merge "Total Collected" as the first item
        $allStats = collect(['Total Collected' => $grandTotal])->merge($methodStats);

        // Split into rows of 3
        $rows = $allStats->chunk(3);
    @endphp

    <table class="stats-table">
        @foreach($rows as $row)
        <tr>
            @foreach($row as $label => $amount)
                <td class="stat-card-cell">
                    @php $isTotal = ($label === 'Total Collected'); @endphp
                    <div class="stat-card {{ $isTotal ? 'card-highlight' : '' }}">
                        <div class="stat-title {{ $isTotal ? 'title-highlight' : '' }}">
                            {{ ucfirst($label) }}
                        </div>
                        <div class="stat-value {{ $isTotal ? 'value-highlight' : '' }}">
                            {{ number_format($amount, 2) }}
                        </div>
                    </div>
                </td>
            @endforeach

            {{-- Fill empty cells if last row has fewer than 3 items --}}
            @for($i = $row->count(); $i < 3; $i++)
                <td class="stat-card-cell"></td>
            @endfor
        </tr>
        @endforeach
    </table>

    <table class="data-table">
        <thead>
            <tr>
                <th width="12%">Date</th>
                <th width="15%">Ref</th>
                <th width="15%">Branch</th>
                <th width="20%">Customer</th>
                <th width="12%">Method</th>
                <th width="14%">Received By</th>
                <th width="12%" class="text-right">Amount</th>
            </tr>
        </thead>
        <tbody>
            @foreach($payments as $p)
            <tr>
                <td>{{ $p->payment_date->format('d M Y') }}</td>
                <td style="font-family: monospace;">{{ $p->transaction_ref }}</td>
                <td>{{ $p->branch->name ?? '-' }}</td>
                <td>{{ $p->payable->customer->name ?? 'Walk-in' }}</td>
                <td>{{ ucfirst(str_replace('_', ' ', $p->method ?? '-')) }}</td>
                <td>{{ $p->user->name ?? 'System' }}</td>
                <td class="text-right amount">{{ number_format($p->amount, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="6" align="right" style="padding-right: 10px;">TOTAL COLLECTED:</td>
                <td class="text-right amount total-cell">{{ number_format($grandTotal, 2) }}</td>
            </tr>
        </tfoot>
    </table>

    <div style="text-align: right; margin-top: 10px; font-size: 8px; color: #888;">
        Total Records: {{ $payments->count() }}
    </div>
</x-pdf-layout>
