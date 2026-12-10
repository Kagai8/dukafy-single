<x-pdf-layout doc-title="Sessions Audit Log" :doc-ref="now()->format('d M Y, h:i A')" footer-note="CONFIDENTIAL AUDIT" :show-meta="true">
    <x-slot:styles>
        .status-badge { padding: 2px 4px; border-radius: 3px; font-size: 8px; text-transform: uppercase; color: #fff; font-weight: bold; }
        .status-open { background: #16a34a; }
        .status-closed { background: #555; }

        .stats-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
        .stat-card-cell { width: 25%; padding: 4px; vertical-align: top; }
        .stat-card { border: 1px solid #e5e7eb; background: #ffffff; padding: 8px; border-radius: 4px; }
        .stat-title { font-size: 8px; text-transform: uppercase; color: #6b7280; font-weight: bold; }
        .stat-value { font-size: 11px; font-weight: bold; color: #111; margin-top: 2px; }
        .card-highlight { background: #ecfdf5; border-color: #a7f3d0; }
        .title-highlight { color: #047857; }

        .negative { color: #dc2626; }
        .positive { color: #16a34a; }
    </x-slot:styles>

    @php
        $totalSessions = $sessions->count();
        $totalDiscrepancy = $sessions->sum('cash_difference');
        $openSessions = $sessions->where('status', 'open')->count();
        $shortages = $sessions->where('cash_difference', '<', 0)->count();
    @endphp

    <table class="stats-table">
        <tr>
            <td class="stat-card-cell">
                <div class="stat-card card-highlight">
                    <div class="stat-title title-highlight">Total Shifts</div>
                    <div class="stat-value title-highlight">{{ $totalSessions }}</div>
                </div>
            </td>
            <td class="stat-card-cell">
                <div class="stat-card">
                    <div class="stat-title">Net Discrepancy</div>
                    <div class="stat-value {{ $totalDiscrepancy < 0 ? 'negative' : '' }}">
                        {{ number_format($totalDiscrepancy, 2) }}
                    </div>
                </div>
            </td>
            <td class="stat-card-cell">
                <div class="stat-card">
                    <div class="stat-title">Active Shifts</div>
                    <div class="stat-value">{{ $openSessions }}</div>
                </div>
            </td>
            <td class="stat-card-cell">
                <div class="stat-card">
                    <div class="stat-title">Shortage Events</div>
                    <div class="stat-value negative">{{ $shortages }}</div>
                </div>
            </td>
        </tr>
    </table>

    <table class="data-table">
        <thead>
            <tr>
                <th width="8%">ID</th>
                <th width="15%">Cashier</th>
                <th width="12%">Branch</th>
                <th width="12%">Opened</th>
                <th width="12%">Closed</th>
                <th width="10%" class="text-right">Opening</th>
                <th width="10%" class="text-right">Closing</th>
                <th width="10%" class="text-right">Diff</th>
                <th width="8%" align="center">Status</th>
            </tr>
        </thead>
        <tbody>
            @foreach($sessions as $s)
                <tr>
                    <td class="amount">#{{ $s->id }}</td>
                    <td>{{ $s->user->name ?? 'Unknown' }}</td>
                    <td>{{ $s->branch->name ?? '-' }}</td>
                    <td>{{ $s->start_time->format('d M H:i') }}</td>
                    <td>{{ $s->end_time ? $s->end_time->format('d M H:i') : '-' }}</td>
                    <td class="text-right amount">{{ number_format($s->opening_cash, 2) }}</td>
                    <td class="text-right amount">{{ number_format($s->closing_cash, 2) }}</td>
                    <td class="text-right amount {{ $s->cash_difference < 0 ? 'negative' : ($s->cash_difference > 0 ? 'positive' : '') }}">
                        {{ number_format($s->cash_difference, 2) }}
                    </td>
                    <td align="center">
                        <span class="status-badge {{ $s->status == 'open' ? 'status-open' : 'status-closed' }}">
                            {{ strtoupper($s->status) }}
                        </span>
                    </td>
                </tr>
            @endforeach
        </tbody>
    </table>
</x-pdf-layout>
