<x-pdf-layout doc-title="Outgoing Payments">
    <x-slot:styles>
        /* STATS GRID (3 Cols) */
        .stats-table { width: 100%; margin-bottom: 15px; }
        .stat-card-cell { width: 33.33%; padding: 4px; vertical-align: top; }
        .stat-card { border: 1px solid #e5e7eb; background: #ffffff; padding: 10px; border-radius: 4px; }
        .stat-title { font-size: 8px; text-transform: uppercase; color: #6b7280; font-weight: bold; }
        .stat-value { font-size: 12px; font-weight: bold; color: #111; margin-top: 4px; }
        .card-highlight { background: #ecfdf5; border-color: #a7f3d0; }
        .title-highlight { color: #047857; }

        .total-row { background: #eee; font-weight: bold; }
        .total-cell { color: #047857; border-top: 2px solid #047857; }
    </x-slot:styles>

    @php
        $grandTotal = $payments->sum('amount');
        $typeStats = $payments->groupBy('type')->map(fn($row) => $row->sum('amount'))->sortDesc();
        $allStats = collect(['Total Outgoing' => $grandTotal])->merge($typeStats);
        $rows = $allStats->chunk(3);
    @endphp

    <table class="stats-table">
        @foreach($rows as $row)
        <tr>
            @foreach($row as $label => $amount)
                <td class="stat-card-cell">
                    @php $isTotal = ($label === 'Total Outgoing'); @endphp
                    <div class="stat-card {{ $isTotal ? 'card-highlight' : '' }}">
                        <div class="stat-title {{ $isTotal ? 'title-highlight' : '' }}">{{ ucfirst($label) }}</div>
                        <div class="stat-value {{ $isTotal ? 'title-highlight' : '' }}">{{ number_format($amount, 2) }}</div>
                    </div>
                </td>
            @endforeach
            @for($i = $row->count(); $i < 3; $i++) <td class="stat-card-cell"></td> @endfor
        </tr>
        @endforeach
    </table>

    <table class="data-table">
        <thead>
            <tr>
                <th width="12%">Date</th>
                <th width="10%">Type</th>
                <th width="15%">Branch</th>
                <th width="20%">Paid To</th>
                <th width="10%">Method</th>
                <th width="12%">Authorized By</th>
                <th width="10%" class="text-right">Amount</th>
            </tr>
        </thead>
        <tbody>
            @foreach($payments as $p)
            <tr>
                <td>{{ $p->payment_date->format('d M Y') }}</td>
                <td>{{ ucfirst($p->type) }}</td>
                <td>{{ $p->branch->name ?? '-' }}</td>
                <td>{{ $p->customer->name ?? 'Walk-in' }}</td>
                <td>{{ ucfirst($p->method) }}</td>
                <td>{{ $p->user->name ?? 'System' }}</td>
                <td class="text-right amount">{{ number_format($p->amount, 2) }}</td>
            </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="6" align="right" style="padding-right: 10px;">TOTAL OUTGOING:</td>
                <td class="text-right amount total-cell">{{ number_format($grandTotal, 2) }}</td>
            </tr>
        </tfoot>
    </table>
</x-pdf-layout>
