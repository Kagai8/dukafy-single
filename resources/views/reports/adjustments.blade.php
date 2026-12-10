@php
    $data = $data ?? collect();
    $stats = $stats ?? [];
    $filters = $filters ?? [];
    $branch = $branch ?? null;
    $periodStart = ! empty($filters['start_date']) ? $filters['start_date'] : 'All time';
    $periodEnd = ! empty($filters['end_date']) ? $filters['end_date'] : 'Present';
    $netImpact = (float) ($stats['net_value_impact'] ?? 0);
    $itemsAffected = (float) ($stats['items_affected'] ?? 0);
@endphp

<x-pdf-layout doc-title="Adjustment Report" :doc-ref="'ADJ-' . now()->timestamp" :branch="$branch" :show-meta="true" :compact="false">
    <x-slot:styles>
        .stats-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        .stat-card { border: 1px solid #e2e8f0; padding: 8px 10px; background-color: #ecfdf5; }
        .stat-title { font-size: 8px; text-transform: uppercase; color: #6b7280; font-weight: bold; }
        .stat-value { font-size: 13px; font-weight: bold; margin-top: 4px; color: #111; }
        .impact-positive { color: #16a34a; }
        .impact-negative { color: #dc2626; }
    </x-slot:styles>

    <table class="info-table" style="margin-bottom: 12px;">
        <tr>
            <th style="width: 18%;">Report</th>
            <td>Inventory Adjustment Audit</td>
            <th style="width: 18%;">Period</th>
            <td>{{ $periodStart }} to {{ $periodEnd }}</td>
            <th style="width: 18%;">Branch</th>
            <td>{{ $branch->name ?? 'All Branches' }}</td>
        </tr>
    </table>

    <table class="stats-table">
        <tr>
            <td width="50%" style="padding-right: 8px;">
                <div class="stat-card">
                    <div class="stat-title">Net Value Impact</div>
                    <div class="stat-value {{ $netImpact >= 0 ? 'impact-positive' : 'impact-negative' }}">
                        KSh {{ number_format($netImpact, 2) }}
                    </div>
                </div>
            </td>
            <td width="50%">
                <div class="stat-card">
                    <div class="stat-title">Items Affected</div>
                    <div class="stat-value">{{ number_format($itemsAffected) }} Units</div>
                </div>
            </td>
        </tr>
    </table>

    <div class="section-title">Adjustment Log</div>

    @if($data->isEmpty())
        <div class="empty">No records matched the selected filters.</div>
    @else
        <table class="data-table">
            <thead>
                <tr>
                    <th>Date</th>
                    <th>Product</th>
                    <th>Branch</th>
                    <th>Reason</th>
                    <th class="text-right">Before</th>
                    <th class="text-right">Adj Qty</th>
                    <th class="text-right">After</th>
                    <th class="text-right">Value Impact</th>
                </tr>
            </thead>
            <tbody>
                @foreach($data as $row)
                    @php
                        $impact = (float) ($row->value_impact ?? 0);
                        $adjustedQty = (float) ($row->adjusted_qty ?? 0);
                    @endphp
                    <tr>
                        <td>{{ optional($row->created_at)->format('d/m/y H:i') ?? '—' }}</td>
                        <td class="font-bold">{{ $row->product_name ?? '—' }}</td>
                        <td>{{ $row->branch_name ?? '—' }}</td>
                        <td>{{ $row->reason_name ?? '—' }}</td>
                        <td class="text-right">{{ number_format((float) ($row->old_stock ?? 0)) }}</td>
                        <td class="text-right font-bold">{{ $adjustedQty > 0 ? '+' : '' }}{{ number_format($adjustedQty, 2) }}</td>
                        <td class="text-right">{{ number_format((float) ($row->new_stock ?? 0)) }}</td>
                        <td class="text-right {{ $impact >= 0 ? 'impact-positive' : 'impact-negative' }}">
                            {{ number_format($impact, 2) }}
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
