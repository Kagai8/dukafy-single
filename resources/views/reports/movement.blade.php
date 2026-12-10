@php
    $data = $data ?? collect();
    $stats = $stats ?? [];
    $filters = $filters ?? [];
    $branch = $branch ?? null;
    $periodStart = ! empty($filters['start_date']) ? $filters['start_date'] : 'All time';
    $periodEnd = ! empty($filters['end_date']) ? $filters['end_date'] : 'Present';
    $statCards = [
        'total_transfers' => 'Total Transfers',
        'units_moved' => 'Units Moved',
        'completed_transfers' => 'Completed',
    ];
@endphp

<x-pdf-layout doc-title="Stock Movement Report" :doc-ref="'MOV-' . now()->timestamp" :branch="$branch" :show-meta="true" :compact="false">
    <x-slot:styles>
        .stats-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        .stat-card { border: 1px solid #e2e8f0; padding: 8px 10px; background-color: #ecfdf5; }
        .stat-title { font-size: 8px; text-transform: uppercase; color: #6b7280; font-weight: bold; }
        .stat-value { font-size: 13px; font-weight: bold; margin-top: 4px; color: #111; }
        .badge-pending { background-color: #fef9c3; color: #854d0e; border: 1px solid #fde68a; }
        .badge-received { background-color: #dcfce7; color: #166534; border: 1px solid #bbf7d0; }
    </x-slot:styles>

    <table class="info-table" style="margin-bottom: 12px;">
        <tr>
            <th style="width: 18%;">Report</th>
            <td>Stock Movement</td>
            <th style="width: 18%;">Period</th>
            <td>{{ $periodStart }} to {{ $periodEnd }}</td>
            <th style="width: 18%;">Branch Context</th>
            <td>{{ $branch->name ?? 'All Branches' }}</td>
        </tr>
    </table>

    <table class="stats-table">
        <tr>
            @foreach($statCards as $key => $label)
                <td width="33%" style="padding-right: 8px;">
                    <div class="stat-card">
                        <div class="stat-title">{{ $label }}</div>
                        <div class="stat-value">{{ number_format((float) ($stats[$key] ?? 0)) }}</div>
                    </div>
                </td>
            @endforeach
        </tr>
    </table>

    <div class="section-title">Transfer Movement Detail</div>

    @if($data->isEmpty())
        <div class="empty">No records matched the selected filters.</div>
    @else
        <table class="data-table">
            <thead>
                <tr>
                    <th>Date</th>
                    <th>Ref #</th>
                    <th>Product</th>
                    <th>Source Branch</th>
                    <th>Destination Branch</th>
                    <th class="text-right">Qty</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>
                @foreach($data as $row)
                    @php
                        $status = strtolower((string) ($row->status ?? 'pending'));
                    @endphp
                    <tr>
                        <td>{{ optional($row->created_at)->format('d/m/Y') ?? '—' }}</td>
                        <td class="code-cell">{{ $row->reference_number ?? '—' }}</td>
                        <td>{{ $row->product_name ?? '—' }}</td>
                        <td>{{ $row->source_name ?? '—' }}</td>
                        <td>{{ $row->destination_name ?? '—' }}</td>
                        <td class="text-right">{{ number_format((float) ($row->quantity ?? 0)) }}</td>
                        <td>
                            <span class="badge {{ $status === 'received' ? 'badge-received' : 'badge-pending' }}">
                                {{ $status !== '' ? $status : 'pending' }}
                            </span>
                        </td>
                    </tr>
                @endforeach
            </tbody>
        </table>

        <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
            <strong>Total Records:</strong> {{ count($data) }}
        </div>
    @endif
</x-pdf-layout>
