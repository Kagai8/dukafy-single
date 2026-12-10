@php
    $tab = $tab ?? 'profit_loss';
    $filters = $filters ?? [];
    $rows = $rows ?? collect();
    $reportLabel = str_replace('_', ' ', ucfirst($tab)) . ' Report';
    $periodStart = ! empty($filters['start_date']) ? $filters['start_date'] : 'All time';
    $periodEnd = ! empty($filters['end_date']) ? $filters['end_date'] : 'Present';
@endphp

<x-pdf-layout :doc-title="$reportLabel" :doc-ref="'FIN-' . now()->timestamp" :show-meta="true" :compact="false">
    <table class="info-table" style="margin-bottom: 12px;">
        <tr>
            <th style="width: 18%;">Report</th>
            <td>{{ $reportLabel }}</td>
            <th style="width: 18%;">Period</th>
            <td>{{ $periodStart }} to {{ $periodEnd }}</td>
            <th style="width: 18%;">Rows</th>
            <td>{{ $rows->count() }}</td>
        </tr>
    </table>

    @if($rows->isEmpty())
        <div class="empty">No records matched the selected filters.</div>
    @else
        <table class="data-table">
            <thead>
                <tr>
                    @switch($tab)
                        @case('performance')
                            <th>Product</th><th>SKU</th><th class="text-right">Qty Sold</th>
                            <th class="text-right">Revenue</th><th class="text-right">Profit</th><th class="text-right">Margin %</th>
                            @break
                        @case('tax_summary')
                            <th>Invoice #</th><th>Customer</th><th>Invoice Date</th>
                            <th class="text-right">Sub Total</th><th class="text-right">Tax</th><th class="text-right">Total</th><th>Status</th>
                            @break
                        @case('payments')
                            <th>Method</th><th>Cashier</th><th class="text-right">Tendered</th>
                            <th class="text-right">Change</th><th class="text-right">Net</th><th>Date</th>
                            @break
                        @case('debt_aging')
                            <th>Customer</th><th class="text-right">Principal</th><th class="text-right">Balance</th>
                            <th>Due Date</th><th>Status</th><th class="text-right">Days Overdue</th>
                            @break
                        @case('refunds_voids')
                            <th>Reference #</th><th>Staff</th><th class="text-right">Amount</th>
                            <th>Reason</th><th>Voided At</th><th>Type</th>
                            @break
                        @default
                            <th>Date</th><th>Reference #</th><th>Product</th><th>Branch</th><th class="text-right">Qty</th>
                            <th class="text-right">Unit Price</th><th class="text-right">Total</th>
                            <th class="text-right">Unit Cost</th><th class="text-right">Gross Profit</th>
                    @endswitch
                </tr>
            </thead>
            <tbody>
                @foreach($rows as $row)
                    <tr>
                        @switch($tab)
                            @case('performance')
                                <td class="font-bold">{{ $row->product_name ?? '—' }}</td>
                                <td>{{ $row->sku ?? '—' }}</td>
                                <td class="text-right">{{ (int) $row->total_qty_sold }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->total_revenue, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->total_profit, 2) }}</td>
                                <td class="text-right">{{ number_format((float) $row->avg_margin, 2) }}%</td>
                                @break
                            @case('tax_summary')
                                <td class="code-cell">{{ $row->invoice_number ?? '—' }}</td>
                                <td>{{ $row->customer_name ?? '—' }}</td>
                                <td>{{ $row->invoice_date ?? '—' }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->sub_total, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->tax_amount, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->total_amount, 2) }}</td>
                                <td class="uppercase">{{ $row->status ?? '—' }}</td>
                                @break
                            @case('payments')
                                <td class="uppercase">{{ $row->payment_method ?? '—' }}</td>
                                <td>{{ $row->user_name ?? '—' }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->amount_tendered, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->change_given, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->net_amount, 2) }}</td>
                                <td>{{ $row->created_at ?? '—' }}</td>
                                @break
                            @case('debt_aging')
                                <td class="font-bold">{{ $row->customer_name ?? '—' }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->principal_amount, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->balance, 2) }}</td>
                                <td>{{ $row->due_date ?? '—' }}</td>
                                <td class="uppercase">{{ $row->status ?? '—' }}</td>
                                <td class="text-right">{{ (int) $row->days_overdue }}</td>
                                @break
                            @case('refunds_voids')
                                <td class="code-cell">{{ $row->reference_no ?? '—' }}</td>
                                <td>{{ $row->staff_name ?? '—' }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->amount, 2) }}</td>
                                <td>{{ $row->reason_note ?? '—' }}</td>
                                <td>{{ $row->created_at ?? '—' }}</td>
                                <td class="uppercase">{{ $row->void_type ?? '—' }}</td>
                                @break
                            @default
                                <td>{{ $row->created_at ?? '—' }}</td>
                                <td class="code-cell">{{ $row->reference_no ?? '—' }}</td>
                                <td class="font-bold">{{ $row->product_name ?? '—' }}</td>
                                <td>{{ $row->branch_name ?? '—' }}</td>
                                <td class="text-right">{{ (int) $row->quantity }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->unit_price, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->total_price, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->unit_cost, 2) }}</td>
                                <td class="text-right amount">{{ number_format((float) $row->gross_profit, 2) }}</td>
                        @endswitch
                    </tr>
                @endforeach
            </tbody>
        </table>

        <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
            <strong>Total Rows:</strong> {{ $rows->count() }}
        </div>
    @endif
</x-pdf-layout>
