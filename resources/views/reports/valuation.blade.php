@php
    $data = $data ?? collect();
    $stats = $stats ?? [];
    $filters = $filters ?? [];
    $branch = $branch ?? null;
    $periodStart = ! empty($filters['start_date']) ? $filters['start_date'] : 'All time';
    $periodEnd = ! empty($filters['end_date']) ? $filters['end_date'] : 'Present';
    $statCards = [
        'total_asset_value' => ['label' => 'Total Asset Value', 'money' => true],
        'potential_revenue' => ['label' => 'Potential Revenue', 'money' => true],
        'total_units' => ['label' => 'Total Units', 'money' => false],
    ];
@endphp

<x-pdf-layout doc-title="Valuation Report" :doc-ref="'VAL-' . now()->timestamp" :branch="$branch" :show-meta="true" :compact="false">
    <x-slot:styles>
        .stats-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        .stat-card { border: 1px solid #e2e8f0; padding: 8px 10px; background-color: #ecfdf5; }
        .stat-title { font-size: 8px; text-transform: uppercase; color: #6b7280; font-weight: bold; }
        .stat-value { font-size: 13px; font-weight: bold; margin-top: 4px; color: #111; }
    </x-slot:styles>

    <table class="info-table" style="margin-bottom: 12px;">
        <tr>
            <th style="width: 18%;">Report</th>
            <td>Valuation BI</td>
            <th style="width: 18%;">Period</th>
            <td>{{ $periodStart }} to {{ $periodEnd }}</td>
            <th style="width: 18%;">Branch Scope</th>
            <td>{{ $branch->name ?? 'All Branches' }}</td>
        </tr>
    </table>

    <table class="stats-table">
        <tr>
            @foreach($statCards as $key => $meta)
                <td width="33%" style="padding-right: 8px;">
                    <div class="stat-card">
                        <div class="stat-title">{{ $meta['label'] }}</div>
                        <div class="stat-value">
                            @if($meta['money'])
                                KSh {{ number_format((float) ($stats[$key] ?? 0), 2) }}
                            @else
                                {{ number_format((float) ($stats[$key] ?? 0)) }}
                            @endif
                        </div>
                    </div>
                </td>
            @endforeach
        </tr>
    </table>

    <div class="section-title">Stock Valuation Detail</div>

    @if($data->isEmpty())
        <div class="empty">No records matched the selected filters.</div>
    @else
        <table class="data-table">
            <thead>
                <tr>
                    <th width="4%">#</th>
                    <th>Product</th>
                    <th>Branch</th>
                    <th class="text-right">Buying Price</th>
                    <th class="text-right">Retail Price</th>
                    <th class="text-right">Stock</th>
                    <th class="text-right">Asset Value</th>
                </tr>
            </thead>
            <tbody>
                @foreach($data as $row)
                    <tr>
                        <td align="center">{{ $loop->iteration }}</td>
                        <td class="font-bold">{{ $row->product_name ?? '—' }}</td>
                        <td>{{ $row->branch_name ?? '—' }}</td>
                        <td class="text-right">{{ number_format((float) ($row->buying_price ?? 0), 2) }}</td>
                        <td class="text-right">{{ number_format((float) ($row->retail_price ?? 0), 2) }}</td>
                        <td class="text-right">{{ number_format((float) ($row->current_stock ?? 0)) }}</td>
                        <td class="text-right amount">{{ number_format((float) ($row->asset_value ?? 0), 2) }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>

        <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
            <strong>Total Records:</strong> {{ count($data) }}
        </div>
    @endif
</x-pdf-layout>
