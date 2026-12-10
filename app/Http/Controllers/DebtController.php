<?php

namespace App\Http\Controllers;

use App\Models\BranchPaymentSetting;
use App\Models\CardTransaction;
use App\Models\Customer;
use App\Models\CustomerDebt;
use App\Models\DebtAllocation;
use App\Models\DebtRepayment;
use App\Models\Invoice;
use App\Models\ManualTransaction;
use App\Models\MpesaTransaction;
use App\Models\Payment;
use App\Models\PaymentToCustomer;
use App\Models\PosSale;
use App\Models\Sale;
use App\Support\InvoiceLedger;
use App\Support\MoneyTrail;
use App\Support\PesapalGateway;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class DebtController extends Controller
{
    /**
     * LEVEL 1: DEBTORS LIST (Aggregated View)
     */
    public function index(Request $request)
    {
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));

        $branchId = Auth::user()->isGlobal() ? null : Auth::user()->branch_id;

        // 🟢 1. STATS LOGIC (Using CustomerDebt Model)
        // Total amount owed across all active debt records
        $totalOutstanding = \App\Models\CustomerDebt::where('status', 'active')
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->sum('balance');

        // Count unique customers who actually owe money
        $debtorsCount = \App\Models\Customer::whereHas('debts', function ($q) use ($branchId) {
            $q->where('status', 'active')->where('balance', '>', 0)
                ->when($branchId, fn ($qq) => $qq->where('branch_id', $branchId));
        })->count();

        // Average Debt
        $avgDebt = $debtorsCount > 0 ? $totalOutstanding / $debtorsCount : 0;

        $stats = [
            'total_outstanding' => $totalOutstanding,
            'debtors_count' => $debtorsCount,
            'avg_debt' => $avgDebt,
        ];
        // 🟢 END STATS

        $query = \App\Models\Customer::query()
            ->withSum(['debts as total_debt' => function ($q) use ($branchId) {
                $q->where('status', 'active')
                    ->when($branchId, fn ($qq) => $qq->where('branch_id', $branchId));
            }], 'balance')
            ->whereHas('debts', function ($q) use ($branchId) {
                $q->where('status', 'active')
                    ->where('balance', '>', 0)
                    ->when($branchId, fn ($qq) => $qq->where('branch_id', $branchId));
            });

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('phone', 'ilike', "%{$search}%"); // Assuming 'phone' or 'number'
            });
        }

        $query->orderByDesc('total_debt');

        $totalCount = \App\Models\Customer::count();
        $filteredCount = $query->count();

        $debtors = $query->paginate($perPage)->withQueryString()->through(function (Customer $customer) {
            return [
                'id' => $customer->id,
                'name' => $customer->name,
                'phone' => $customer->number ?? 'N/A',
                'credit_limit' => $customer->credit_limit,
                'total_debt' => $customer->total_debt ?? 0,
                'usage_percent' => $customer->credit_limit > 0
                    ? round(($customer->total_debt / $customer->credit_limit) * 100, 1)
                    : ($customer->total_debt > 0 ? 100 : 0),
            ];
        });

        return Inertia::render('debts/index', [
            'debtors' => $debtors,
            'filters' => $request->only(['search', 'perPage']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => $stats, // 🟢 PASS STATS
        ]);
    }

    /**
     * LEVEL 2: CUSTOMER STATEMENT (Drill Down)
     */
    public function show(Customer $customer)
    {
        $branchId = Auth::user()->isGlobal() ? null : Auth::user()->branch_id;

        $debts = $customer->debts()
            ->where('status', 'active')
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->with('source')
            ->orderBy('due_date', 'asc')
            ->get()
            ->map(function (CustomerDebt $debt) {
                return [
                    'id' => $debt->id,
                    'date' => $debt->created_at->format('Y-m-d'),
                    'due_date' => $debt->due_date ? $debt->due_date->format('Y-m-d') : '-',
                    'source_ref' => $debt->source ? ($debt->source->invoice_number ?? $debt->source->receipt_number ?? 'Manual') : 'Opening Bal',
                    'original_amount' => $debt->principal_amount,
                    'balance' => $debt->balance,
                    'days_overdue' => Carbon::now()->diffInDays($debt->due_date, false) * -1,
                ];
            });

        return Inertia::render('debts/show', [
            'customer' => [
                'id' => $customer->id,
                'name' => $customer->name,
                'phone' => $customer->number,
                'credit_limit' => $customer->credit_limit,
                'total_debt' => $debts->sum('balance'),
            ],
            'debts' => $debts,
        ]);
    }

    /**
     * LEVEL 3: REPAYMENT ACTION
     */
    public function store(Request $request)
    {
        Log::info('DebtRepayment: Request received', $request->all());

        $methods = ['cash', 'mpesa', 'card', 'bank_transfer', 'other'];

        $validated = $request->validate([
            'customer_id' => 'required|exists:customers,id',
            'amount' => 'required_without:payments|numeric|min:0.01',
            'payment_date' => 'required|date',
            'method' => ['nullable', 'string', Rule::in($methods)],
            'transaction_ref' => 'nullable|string|max:120',
            'gateway' => 'nullable|string|max:40',
            'card_type' => 'nullable|string|max:20',
            'card_last_four' => 'nullable|string|max:4',
            'card_auth_code' => 'nullable|string|max:40',
            'payments' => 'nullable|array|min:1',
            'payments.*.amount' => 'required|numeric|min:0.01',
            'payments.*.method' => ['required', 'string', Rule::in($methods)],
            'payments.*.transaction_ref' => 'nullable|string|max:120',
            'payments.*.gateway' => 'nullable|string|max:40',
            'payments.*.card_type' => 'nullable|string|max:20',
            'payments.*.card_last_four' => 'nullable|string|max:4',
            'payments.*.card_auth_code' => 'nullable|string|max:40',
            'selected_debt_ids' => 'nullable|array',
            'selected_debt_ids.*' => 'integer',
            'notes' => 'nullable|string|max:500',
        ]);

        $tenderLines = ! empty($validated['payments'])
            ? collect($validated['payments'])->map(fn (array $line) => [
                'method' => $line['method'],
                'amount' => round((float) $line['amount'], 2),
                'transaction_ref' => $line['transaction_ref'] ?? null,
                'gateway' => $line['gateway'] ?? null,
                'card_type' => $line['card_type'] ?? null,
                'card_last_four' => $line['card_last_four'] ?? null,
                'card_auth_code' => $line['card_auth_code'] ?? null,
            ])->all()
            : [[
                'method' => $validated['method'] ?? 'cash',
                'amount' => round((float) $validated['amount'], 2),
                'transaction_ref' => $validated['transaction_ref'] ?? null,
                'gateway' => $validated['gateway'] ?? null,
                'card_type' => $validated['card_type'] ?? null,
                'card_last_four' => $validated['card_last_four'] ?? null,
                'card_auth_code' => $validated['card_auth_code'] ?? null,
            ]];

        Log::info('DebtRepayment: Validation passed.');

        DB::beginTransaction();
        try {
            $user = Auth::user();
            $amountPaid = round(array_sum(array_column($tenderLines, 'amount')), 2);

            if ($amountPaid <= 0) {
                throw new \RuntimeException('Enter an amount to receive.');
            }

            foreach ($tenderLines as $line) {
                BranchPaymentSetting::assertEnabled((int) $user->branch_id, $line['method']);
            }

            // 1. Lock the customer's open debts so two tills cannot spend the
            // same balance twice.
            $query = CustomerDebt::where('customer_id', $validated['customer_id'])
                ->where('status', 'active')
                ->where('balance', '>', 0)
                ->when(! $user->isGlobal(), fn ($q) => $q->where('branch_id', $user->branch_id))
                ->lockForUpdate();

            if (! empty($validated['selected_debt_ids'])) {
                $query->whereIn('id', $validated['selected_debt_ids']);
            } else {
                $query->orderBy('due_date', 'asc');
            }

            $targets = $query->get();

            if ($targets->isEmpty()) {
                throw new \RuntimeException('This customer has no open balance to repay.');
            }

            // 2. Create the receipt up front, then allocate and correct the
            // applied amount once we know how much of it settled real debts.
            $repayment = DebtRepayment::create([
                'branch_id' => $user->branch_id,
                'user_id' => $user->id,
                'customer_id' => $validated['customer_id'],
                'receipt_number' => 'RPY-'.strtoupper(Str::random(8)),
                'amount_paid' => $amountPaid,
                'payment_date' => $validated['payment_date'],
                'notes' => $validated['notes'] ?? null,
            ]);

            $remainingMoney = $amountPaid;
            $applied = 0.0;

            foreach ($targets as $debt) {
                if ($remainingMoney <= 0) {
                    break;
                }

                $paymentForThisDebt = round(min($remainingMoney, (float) $debt->balance), 2);
                $debt->balance = round((float) $debt->balance - $paymentForThisDebt, 2);

                if ($debt->balance <= 0.009) {
                    $debt->balance = 0;
                    $debt->status = 'cleared';
                    $debt->settled_at = now();
                }

                $debt->save();

                DebtAllocation::create([
                    'debt_repayment_id' => $repayment->id,
                    'customer_debt_id' => $debt->id,
                    'amount' => $paymentForThisDebt,
                ]);

                $this->applyToSourceDocument($debt, $paymentForThisDebt);

                $remainingMoney = round($remainingMoney - $paymentForThisDebt, 2);
                $applied = round($applied + $paymentForThisDebt, 2);
            }

            $repayment->update(['amount_paid' => $applied]);

            // 3. Log the cash that actually settled debt, one row per tender.
            $groupId = 'GRP-'.strtoupper(Str::random(8));
            $unrecorded = $applied;

            foreach ($tenderLines as $line) {
                if ($unrecorded <= 0.009) {
                    break;
                }

                $lineApplied = round(min($line['amount'], $unrecorded), 2);
                $this->createPaymentRecord($repayment, $line, $lineApplied, $groupId);
                $unrecorded = round($unrecorded - $lineApplied, 2);
            }

            // 4. Handle overpayment (change)
            if ($remainingMoney > 0) {
                PaymentToCustomer::create([
                    'branch_id' => $user->branch_id,
                    'user_id' => $user->id,
                    'customer_id' => $validated['customer_id'],
                    'amount' => $remainingMoney,
                    'type' => 'change',
                    'method' => 'cash',
                    'notes' => "Change from Debt Repayment #{$repayment->receipt_number}",
                    'payment_date' => now(),
                ]);
            }

            DB::commit();
            Log::info('DebtRepayment: Transaction Committed Successfully.');
            // 🟢 NOTIFY BRANCH (Debt Cleared/Paid)
            $customerName = \App\Models\Customer::find($validated['customer_id'])->name ?? 'Customer';

            $this->notifyBranch(
                $user->branch_id,
                'Debt Repayment Received',
                "{$customerName} paid ".number_format($amountPaid).' towards their debt.',
                route('debts.show', $validated['customer_id']) // Link to the customer statement
            );

            $msg = $remainingMoney > 0
                ? 'Repayment Recorded. Change Due: '.number_format($remainingMoney, 2)
                : 'Repayment Recorded Successfully.';

            return back()->with('success', $msg);

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Debt Repayment CRITICAL FAILURE: '.$e->getMessage());
            Log::error($e->getTraceAsString());

            return back()->with('error', 'System Error: '.$e->getMessage());
        }
    }

    /**
     * Keep the source invoice/receipt's settled amount in step with the debt
     * being paid down, so the document and the account never disagree.
     */
    private function applyToSourceDocument(CustomerDebt $debt, float $amount): void
    {
        if ($amount <= 0) {
            return;
        }

        if ($debt->source_type === Invoice::class) {
            $invoice = Invoice::whereKey($debt->source_id)->lockForUpdate()->first();

            if (! $invoice) {
                return;
            }

            $paid = round((float) $invoice->paid_amount + $amount, 2);
            $paid = min($paid, (float) $invoice->total_amount);
            $status = $paid >= ((float) $invoice->total_amount - 0.01) ? 'paid' : 'partial';

            $invoice->update(['paid_amount' => $paid, 'payment_status' => $status]);

            // A debt repayment is real settlement: make sure the sales ledger
            // exists even when the invoice was never paid at the counter.
            InvoiceLedger::sync($invoice, $paid, $status);

            return;
        }

        if ($debt->source_type === PosSale::class) {
            $sale = Sale::where('source_id', $debt->source_id)
                ->where('source_type', PosSale::class)
                ->lockForUpdate()
                ->first();

            if ($sale) {
                $paid = round((float) $sale->paid_amount + $amount, 2);
                $sale->update([
                    'paid_amount' => min($paid, (float) $sale->total_amount),
                    'payment_status' => $paid >= ((float) $sale->total_amount - 0.01) ? 'paid' : 'partial',
                ]);
            }
        }
    }

    private function createPaymentRecord(DebtRepayment $repayment, array $line, float $applied, string $groupId): void
    {
        if ($applied <= 0) {
            return;
        }

        $method = $line['method'];
        $tendered = round((float) $line['amount'], 2);
        $reference = $line['transaction_ref'] ?? null;
        $childModel = null;

        if ($method === 'mpesa') {
            // Claim the confirmed Daraja receipt so the same M-Pesa payment
            // cannot also settle a POS sale or another debt.
            $childModel = MpesaTransaction::claimConfirmed(
                (int) $repayment->branch_id,
                $reference,
                $tendered,
            );

            if (! $childModel) {
                MoneyTrail::assertReferenceUnused($reference);
                $childModel = ManualTransaction::create([
                    'method_category' => 'mpesa_manual',
                    'reference_no' => $reference,
                    'amount_tendered' => $tendered,
                    'notes' => 'Debt Repayment',
                ]);
            }
        } elseif (in_array($method, ['cash', 'bank_transfer', 'other'])) {
            MoneyTrail::assertReferenceUnused($reference);
            $cat = match ($method) {
                'bank_transfer' => 'bank_transfer', 'other' => 'other', default => 'cash'
            };
            $childModel = ManualTransaction::create([
                'method_category' => $cat,
                'reference_no' => $reference,
                'amount_tendered' => $tendered,
                'notes' => 'Debt Repayment',
            ]);
        } elseif ($method === 'card') {
            $claimed = PesapalGateway::claim((int) $repayment->branch_id, $reference, $tendered);

            if (($line['gateway'] ?? null) === PesapalGateway::PROVIDER && ! $claimed) {
                throw new \RuntimeException('This card payment is not confirmed by Pesapal yet. Finish it on the card page, or record the card manually.');
            }

            $childModel = CardTransaction::create([
                'card_type' => $line['card_type'] ?? 'card',
                'auth_code' => $line['card_auth_code'] ?? $reference,
                'last_four' => $line['card_last_four'] ?? null,
            ]);
        }

        if (! $childModel) {
            throw new \RuntimeException("Unsupported payment method: {$method}.");
        }

        $payment = Payment::create([
            'branch_id' => $repayment->branch_id,
            'user_id' => $repayment->user_id,
            'payment_group_id' => $groupId,
            'payable_type' => DebtRepayment::class,
            'payable_id' => $repayment->id,
            'method_type' => $childModel->getMorphClass(),
            'method_id' => $childModel->id,
            'method' => $method,
            'gateway' => $line['gateway'] ?? null,
            'transaction_ref' => $reference,
            'meta' => ['tendered' => $tendered, 'change' => round($tendered - $applied, 2)],
            'amount' => $applied,
            'status' => 'completed',
            'payment_date' => $repayment->payment_date,
        ]);

        if ($childModel instanceof MpesaTransaction) {
            $childModel->update(['payment_id' => $payment->id]);
        }
    }

    // --- EXPORTS ---

    public function exportDebtorsPdf($ids)
    {
        $idArray = array_filter(explode(',', $ids));
        if (empty($idArray)) {
            return back()->with('error', 'No records selected.');
        }

        // 1. Context
        $company = \App\Models\CompanySetting::where('is_default', true)->first();
        $branch = \Illuminate\Support\Facades\Auth::user()->branch ?? \App\Models\Branch::first();
        $branchId = Auth::user()->isGlobal() ? null : Auth::user()->branch_id;

        // 2. Data with Eager Loading
        $debtors = \App\Models\Customer::whereIn('id', $idArray)
            ->with('branch:id,name') // 🟢 LOAD STORE RELATIONSHIP
            ->withSum(['debts' => fn ($q) => $q->where('status', 'active')
                ->when($branchId, fn ($qq) => $qq->where('branch_id', $branchId))], 'balance')
            ->whereHas('debts', function ($q) use ($branchId) {
                $q->where('status', 'active')->where('balance', '>', 0)
                    ->when($branchId, fn ($qq) => $qq->where('branch_id', $branchId));
            })
            ->get()
            ->sortByDesc('debts_sum_balance');

        // 3. Stats
        $totalOutstanding = $debtors->sum('debts_sum_balance');
        $debtorsCount = $debtors->count();
        $avgDebt = $debtorsCount > 0 ? $totalOutstanding / $debtorsCount : 0;

        $stats = [
            'total_outstanding' => $totalOutstanding,
            'debtors_count' => $debtorsCount,
            'avg_debt' => $avgDebt,
        ];

        $pdf = Pdf::loadView('debts.list-pdf', compact('debtors', 'branch', 'company', 'stats'))
            ->setPaper('a4', 'portrait');

        return $pdf->download('Debtors_List.pdf');
    }

    public function exportDebtorsExcel($ids)
    {
        // 🟢 1. FILTER IDS
        $idArray = array_filter(explode(',', $ids));

        if (empty($idArray)) {
            return back()->with('error', 'No records selected.');
        }

        $branchId = Auth::user()->isGlobal() ? null : Auth::user()->branch_id;

        $debtors = \App\Models\Customer::whereIn('id', $idArray) // <--- FILTER HERE
            ->withSum(['debts' => fn ($q) => $q->where('status', 'active')
                ->when($branchId, fn ($qq) => $qq->where('branch_id', $branchId))], 'balance')
            ->whereHas('debts', function ($q) use ($branchId) {
                $q->where('status', 'active')->where('balance', '>', 0)
                    ->when($branchId, fn ($qq) => $qq->where('branch_id', $branchId));
            })
            ->get()
            ->sortByDesc('debts_sum_balance');

        return Excel::download(new class($debtors) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\ShouldAutoSize, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $debtors;

            public function __construct($debtors)
            {
                $this->debtors = $debtors;
            }

            public function collection()
            {
                return $this->debtors->map(fn ($c) => [
                    $c->name,
                    $c->phone ?? $c->number ?? '-',
                    $c->branch->name ?? 'Global',
                    (float) $c->credit_limit,
                    (float) $c->debts_sum_balance,
                    $c->credit_limit > 0
                        ? round(($c->debts_sum_balance / $c->credit_limit) * 100, 1).'%'
                        : 'N/A',
                ]);
            }

            public function headings(): array
            {
                return ['Customer Name', 'Phone', 'Branch/Group', 'Credit Limit', 'Total Outstanding', 'Limit Usage'];
            }
        }, 'Debtors_List.xlsx');
    }

    public function exportStatementPdf(Customer $customer)
    {
        // 🟢 1. FETCH STORE CONTEXT (For the PDF Header)
        // Uses the logged-in user's branch, or the first branch in DB as fallback
        $branch = Auth::user()->branch ?? \App\Models\Branch::first();

        // 🟢 2. FETCH DEBTS
        // We get all debts (Active & Settled) to show full history,
        // or you can add ->where('status', 'active') if you only want outstanding ones.
        $branchId = Auth::user()->isGlobal() ? null : Auth::user()->branch_id;

        $debts = $customer->debts()
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->with('source') // Loads the Invoice or Opening Balance source
            ->orderBy('created_at', 'asc')
            ->get();

        // 🟢 3. CALCULATE SUMMARY
        $totalInvoiced = (float) $debts->sum('principal_amount');
        $totalDue = (float) $debts->where('status', 'active')->sum('balance');

        $summary = [
            'invoiced' => $totalInvoiced,
            'paid' => max($totalInvoiced - $totalDue, 0),
            'due' => $totalDue,
        ];

        $pdf = Pdf::loadView('debts.statement-pdf', compact('customer', 'debts', 'branch', 'summary'))
            ->setPaper('a4', 'portrait');

        return $pdf->stream("Statement_{$customer->name}_{{ now()->format('Ymd') }}.pdf");
    }
}
