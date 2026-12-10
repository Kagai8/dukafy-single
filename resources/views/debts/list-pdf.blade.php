<x-pdf-layout doc-title="Debtors List" :doc-ref="'DBT-' . now()->timestamp" :branch="$branch">
    <x-slot:styles>
        /* STAT CARDS */
        .stats-table { width: 100%; margin-bottom: 20px; }
        .stat-card-cell { width: 33.33%; padding: 5px; vertical-align: top; }
        .stat-card { border: 1px solid #e5e7eb; padding: 10px; border-radius: 4px; background: #fff; }
        .stat-title { font-size: 8px; text-transform: uppercase; color: #6b7280; font-weight: bold; letter-spacing: 0.5px; }
        .stat-value { font-size: 14px; font-weight: bold; color: #111; margin-top: 4px; }

        .card-alert { background: #fff1f2; border-color: #fecaca; }
        .text-alert { color: #be123c; }
        .card-info { background: #eff6ff; border-color: #bfdbfe; }
        .text-info { color: #1d4ed8; }

        /* TABLE EXTRAS */
        .amount { font-family: monospace; font-weight: bold; font-size: 10px; }
        .debt-value { color: #dc2626; }
        .customer-cell { font-weight: bold; }
        .usage-badge { padding: 2px 4px; border-radius: 3px; font-size: 7px; font-weight: bold; text-transform: uppercase; }
        .usage-over { background: #fee2e2; color: #b91c1c; }
        .usage-high { background: #fef3c7; color: #b45309; }
        .usage-ok { background: #dcfce7; color: #15803d; }

        .total-row { background: #eee; font-weight: bold; }
        .total-cell { color: #047857; border-top: 2px solid #047857; }
    </x-slot:styles>

    <table class="stats-table">
        <tr>
            <td class="stat-card-cell">
                <div class="stat-card card-alert">
                    <div class="stat-title text-alert">Total Outstanding</div>
                    <div class="stat-value text-alert">{{ number_format($stats['total_outstanding'], 2) }}</div>
                </div>
            </td>
            <td class="stat-card-cell">
                <div class="stat-card card-info">
                    <div class="stat-title text-info">Active Debtors</div>
                    <div class="stat-value text-info">{{ number_format($stats['debtors_count']) }}</div>
                </div>
            </td>
            <td class="stat-card-cell">
                <div class="stat-card">
                    <div class="stat-title">Avg. Debt per Customer</div>
                    <div class="stat-value">{{ number_format($stats['avg_debt'], 2) }}</div>
                </div>
            </td>
        </tr>
    </table>

    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="25%">Customer Name</th>
                <th width="15%">Branch</th>
                <th width="10%">Phone</th>
                <th width="15%" class="text-right">Credit Limit</th>
                <th width="15%" class="text-right">Total Debt</th>
                <th width="8%" class="text-right">Usage</th>
                <th width="7%">Status</th>
            </tr>
        </thead>
        <tbody>
            @foreach($debtors as $c)
            <tr>
                <td>{{ $loop->iteration }}</td>
                <td class="customer-cell">{{ $c->name }}</td>
                <td>{{ $c->branch->name ?? 'Global' }}</td>
                <td>{{ $c->phone ?? $c->number ?? '-' }}</td>
                <td class="text-right amount">{{ number_format($c->credit_limit, 2) }}</td>
                <td class="text-right amount debt-value">{{ number_format($c->debts_sum_balance, 2) }}</td>
                <td class="text-right">
                    @php $usage = $c->credit_limit > 0 ? ($c->debts_sum_balance / $c->credit_limit) * 100 : 0; @endphp
                    {{ number_format($usage, 0) }}%
                </td>
                <td>
                    @if($usage > 100) <span class="usage-badge usage-over">OVER</span>
                    @elseif($usage > 80) <span class="usage-badge usage-high">HIGH</span>
                    @else <span class="usage-badge usage-ok">OK</span> @endif
                </td>
            </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td colspan="5" align="right" style="padding-right: 10px;">TOTAL OUTSTANDING:</td>
                <td class="text-right amount total-cell">
                    {{ number_format($stats['total_outstanding'], 2) }}
                </td>
                <td colspan="2"></td>
            </tr>
        </tfoot>
    </table>
</x-pdf-layout>
