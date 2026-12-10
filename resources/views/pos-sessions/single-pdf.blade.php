<x-pdf-layout doc-title="Shift Closure" :doc-ref="'#' . str_pad($posSession->id, 6, '0', STR_PAD_LEFT)" :branch="$posSession->branch" footer-note="Thank you for your business!" :show-meta="true">
    <x-slot:styles>
        table.data { width: 100%; border-collapse: collapse; font-size: 11px; }
        table.data td { padding: 6px; border-bottom: 1px solid #eee; }
        .text-bold { font-weight: bold; }
        .mono { font-family: monospace; font-size: 12px; }

        .summary-box { background: #ecfdf5; border: 1px solid #a7f3d0; padding: 15px; margin-top: 10px; border-radius: 4px; }
        .final-total { border-top: 2px solid #047857; padding-top: 5px; margin-top: 5px; font-size: 14px; font-weight: bold; color: #047857; }

        .discrepancy-positive { color: #16a34a; }
        .discrepancy-negative { color: #dc2626; }

        .signatures { margin-top: 50px; width: 100%; border-collapse: collapse; }
        .sig-box { border-top: 1px solid #aaa; padding-top: 5px; text-align: center; font-size: 10px; color: #666; }
    </x-slot:styles>

    <table class="data">
        <tr>
            <td width="20%" class="text-bold">Cashier:</td>
            <td width="30%">{{ $posSession->user->name }}</td>
            <td width="20%" class="text-bold">Status:</td>
            <td width="30%">{{ strtoupper($posSession->status) }}</td>
        </tr>
        <tr>
            <td class="text-bold">Opened:</td>
            <td>{{ $posSession->start_time->format('d M Y, H:i') }}</td>
            <td class="text-bold">Closed:</td>
            <td>{{ $posSession->end_time ? $posSession->end_time->format('d M Y, H:i') : 'ACTIVE' }}</td>
        </tr>
        <tr>
            <td class="text-bold">Branch:</td>
            <td colspan="3">{{ strtoupper($posSession->branch->name ?? '—') }}</td>
        </tr>
    </table>

    <div class="section-title">Cash Drawer Reconciliation</div>
    <div class="summary-box">
        <table width="100%">
            <tr>
                <td>Opening Float</td>
                <td class="text-right mono">{{ number_format($posSession->opening_cash, 2) }}</td>
            </tr>
            <tr>
                <td>(+) Cash Sales Collected</td>
                <td class="text-right mono">{{ number_format($paymentBreakdown['cash'], 2) }}</td>
            </tr>
            <tr>
                <td style="border-top: 1px dashed #ccc; padding-top: 5px; font-weight: bold;">(=) Expected Cash in Drawer</td>
                <td class="text-right mono" style="border-top: 1px dashed #ccc; padding-top: 5px; font-weight: bold;">{{ number_format($expectedCash, 2) }}</td>
            </tr>
            <tr>
                <td style="padding-top: 10px;">(-) Actual Closing Count</td>
                <td class="text-right mono" style="padding-top: 10px;">{{ number_format($posSession->closing_cash, 2) }}</td>
            </tr>
            <tr>
                <td class="final-total">VARIANCE / DISCREPANCY</td>
                <td class="text-right mono final-total {{ $posSession->cash_difference < 0 ? 'discrepancy-negative' : 'discrepancy-positive' }}">
                    {{ number_format($posSession->cash_difference, 2) }}
                </td>
            </tr>
        </table>
    </div>

    <div class="section-title">Revenue Breakdown</div>
    <table class="data">
        <thead>
            <tr style="background: #f4f4f4;">
                <th align="left" style="padding: 5px;">Method</th>
                <th align="right" style="padding: 5px;">Amount</th>
            </tr>
        </thead>
        <tbody>
            @foreach($paymentBreakdown as $method => $amount)
                @if($amount > 0)
                    <tr>
                        <td style="text-transform: capitalize;">{{ str_replace('_', ' ', $method) }}</td>
                        <td class="text-right mono">{{ number_format($amount, 2) }}</td>
                    </tr>
                @endif
            @endforeach
            <tr style="background: #eee; font-weight: bold;">
                <td>TOTAL REVENUE</td>
                <td class="text-right mono">{{ number_format(array_sum($paymentBreakdown), 2) }}</td>
            </tr>
        </tbody>
    </table>

    @if($posSession->notes)
        <div class="section-title">Notes</div>
        <div style="border: 1px dashed #ccc; padding: 10px; font-style: italic; background: #fafafa;">
            {{ $posSession->notes }}
        </div>
    @endif

    <table class="signatures">
        <tr>
            <td align="center">
                <div class="sig-box">
                    <strong>{{ $posSession->user->name }}</strong><br>
                    Cashier Signature
                </div>
            </td>
            <td align="center">
                <div class="sig-box">
                    Verified By (Manager)<br>
                    Signature &amp; Date
                </div>
            </td>
        </tr>
    </table>
</x-pdf-layout>
