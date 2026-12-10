<x-pdf-layout
    doc-title="Statement of Account"
    :doc-ref="'STMT-' . $customer->id . '-' . now()->timestamp"
    :branch="$branch"
    footer-note="Thank you for your business!">
    <x-slot:styles>
        /* CUSTOMER BOX */
        .bill-to-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 15px; margin-bottom: 20px; }
        .box-label { font-size: 8px; text-transform: uppercase; color: #64748b; font-weight: bold; letter-spacing: 0.5px; }
        .customer-name { font-size: 14px; font-weight: bold; color: #0f172a; margin: 2px 0 5px 0; }

        /* TABLE EXTRAS */
        .font-mono { font-family: monospace; }
        .bold { font-weight: bold; }
        .source-note { font-size: 8px; color: #666; }
        .settled-mark { font-size: 8px; color: #16a34a; }

        /* SUMMARY TABLE */
        .summary-table { width: 40%; margin-left: 60%; margin-top: 20px; border: 1px solid #047857; border-collapse: collapse; }
        .summary-row { border-bottom: 1px solid #a7f3d0; }
        .summary-label { background: #ecfdf5; padding: 8px; font-weight: bold; color: #047857; }
        .summary-val { padding: 8px; text-align: right; font-weight: bold; }
        .summary-total-row { background: #047857; color: #fff; }
        .summary-total-label { padding: 8px; font-weight: bold; background: transparent; color: #fff; }
        .summary-total-val { padding: 8px; text-align: right; font-weight: bold; background: transparent; color: #fff; }

        /* AGING */
        .aging-block { margin-top: 30px; font-size: 9px; color: #555; }

        /* PAYMENT INSTRUCTIONS (moved from the old tall footer) */
        .payment-instructions { margin-top: 40px; padding-top: 10px; border-top: 1px solid #047857; font-size: 9px; color: #555; }
        .bank-details { margin-top: 5px; padding: 5px; background: #f1f5f9; border: 1px dashed #cbd5e1; }
        .signature-area { margin-top: 20px; text-align: right; }
        .signature-rule { border-top: 1px solid #333; width: 40%; margin-left: 60%; padding-top: 5px; font-size: 9px; }
    </x-slot:styles>

    <div class="bill-to-box">
        <table class="w-full">
            <tr>
                <td width="100%">
                    <div class="box-label">To Customer</div>
                    <div class="customer-name">{{ $customer->name }}</div>
                    <div>{{ $customer->address ?? 'N/A' }}</div>
                    <div>Phone: {{ $customer->phone ?? $customer->number ?? '-' }}</div>
                    <div>Email: {{ $customer->email ?? '-' }}</div>
                </td>
            </tr>
        </table>
    </div>

    <table class="data-table">
        <thead>
            <tr>
                <th width="12%">Date</th>
                <th width="15%">Reference</th>
                <th width="30%">Description / Source</th>
                <th width="10%">Due Date</th>
                <th width="13%" class="text-right">Original Amt</th>
                <th width="10%" class="text-right">Paid</th>
                <th width="10%" class="text-right">Balance</th>
            </tr>
        </thead>
        <tbody>
            @forelse($debts as $debt)
            <tr>
                <td>{{ $debt->created_at?->format('d M Y') ?? '-' }}</td>
                <td class="font-mono">
                    @if($debt->source_type === 'App\\Models\\Invoice')
                        {{ $debt->source->invoice_number ?? 'INV-'.$debt->source_id }}
                    @elseif($debt->source_type === 'App\\Models\\OpeningBalance')
                        OP-BAL
                    @else
                        {{ $debt->source_id }}
                    @endif
                </td>
                <td>
                    {{ ucfirst(class_basename($debt->source_type)) }} #{{ $debt->source_id }}
                    <div class="source-note">Branch: {{ $debt->branch->name ?? $branch->name }}</div>
                </td>
                <td>
                    {{ $debt->due_date ? \Carbon\Carbon::parse($debt->due_date)->format('d/m/y') : '-' }}
                </td>
                <td class="text-right">{{ number_format((float) ($debt->principal_amount ?? 0), 2) }}</td>
                <td class="text-right">
                    @php $paid = (float) ($debt->principal_amount ?? 0) - (float) ($debt->balance ?? 0); @endphp
                    {{ number_format($paid, 2) }}
                </td>
                <td class="text-right bold">
                    {{ number_format((float) ($debt->balance ?? 0), 2) }}
                    @if($debt->balance == 0)
                        <span class="settled-mark">(OK)</span>
                    @endif
                </td>
            </tr>
            @empty
            <tr>
                <td colspan="7" class="text-center" style="padding: 20px; color: #777;">
                    No debt records found for this customer.
                </td>
            </tr>
            @endforelse
        </tbody>
    </table>

    <table class="summary-table" cellspacing="0">
        <tr class="summary-row">
            <td class="summary-label">Total Invoiced</td>
            <td class="summary-val">{{ number_format($summary['invoiced'], 2) }}</td>
        </tr>
        <tr class="summary-row">
            <td class="summary-label">Total Paid</td>
            <td class="summary-val">{{ number_format($summary['paid'], 2) }}</td>
        </tr>
        <tr class="summary-total-row">
            <td class="summary-total-label">TOTAL DUE</td>
            <td class="summary-total-val">{{ number_format($summary['due'], 2) }}</td>
        </tr>
    </table>

    <div class="aging-block">
        <strong>Aging Analysis:</strong> &nbsp;
        Current: {{ number_format($summary['due'], 2) }} &nbsp;|&nbsp;
        30 Days: 0.00 &nbsp;|&nbsp;
        60 Days: 0.00 &nbsp;|&nbsp;
        90+ Days: 0.00
    </div>

    @php
        $billing = config('billing', []);
        $payableTo = $billing['payable_to']
            ?: (\App\Models\CompanySetting::active()?->name ?? optional($branch)->name ?? '—');
        $bankLines = array_filter([
            'Bank' => $billing['bank_name'] ?? null,
            'Acc Name' => $billing['bank_account_name'] ?? null,
            'Acc No' => $billing['bank_account_number'] ?? null,
            'M-Pesa Till' => $billing['mpesa_till'] ?? null,
        ]);
    @endphp

    <div class="payment-instructions">
        <strong>Payment Instructions:</strong><br>
        Please make cheques payable to <strong>{{ $payableTo }}</strong>.

        @if($billing['payment_note'] ?? null)
            <br>{{ $billing['payment_note'] }}
        @endif

        @if(count($bankLines))
            <div class="bank-details">
                @foreach($bankLines as $label => $value)
                    <strong>{{ $label }}:</strong> {{ $value }}<br>
                @endforeach
            </div>
        @endif

        <div class="signature-area">
            <div class="signature-rule">
                Authorized Signature
            </div>
        </div>
    </div>
</x-pdf-layout>
