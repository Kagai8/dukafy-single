<?php

namespace App\Http\Controllers;

use App\Models\DebtRepayment;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\PaymentToCustomer;
use App\Models\PosSale;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class PaymentController extends Controller
{
    public function index(Request $request)
    {
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');

        // Eager Load Polymorphic Relation + Branch + User
        $query = Payment::with([
            'payable',
            'branch:id,name',
            'user:id,name',
        ]);

        // 🟢 SEARCH LOGIC
        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('transaction_ref', 'ilike', "%{$search}%")
                    ->orWhere('method', 'ilike', "%{$search}%")
                    ->orWhere('payment_group_id', 'ilike', "%{$search}%")
                  // Search Relations
                    ->orWhereHas('branch', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                    ->orWhereHas('user', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                  // Polymorphic Search (Customer via Payable)
                    ->orWhereHasMorph('payable', [Invoice::class, PosSale::class], function ($q) use ($search) {
                        $q->whereHas('customer', fn ($c) => $c->where('name', 'ilike', "%{$search}%"))
                            ->orWhere('invoice_number', 'ilike', "%{$search}%") // Invoice
                            ->orWhere('receipt_number', 'ilike', "%{$search}%"); // POS
                    });
            });
        }

        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;
            if ($start && $end) {
                $query->whereBetween('payment_date', [$start, $end]);
            } elseif ($start) {
                $query->whereDate('payment_date', '>=', $start);
            } elseif ($end) {
                $query->whereDate('payment_date', '<=', $end);
            }
        }

        // 🟢 STATS — net cash in (credit settlements are not cash, change and
        // refunds are cash out).
        $statQuery = Payment::where('status', 'completed')->where('method', '!=', 'credit_limit');

        if ($dateFrom) {
            $statQuery->whereDate('payment_date', '>=', Carbon::parse($dateFrom));
        }
        if ($dateTo) {
            $statQuery->whereDate('payment_date', '<=', Carbon::parse($dateTo));
        }

        $statPayments = (clone $statQuery)->get(['method', 'amount']);

        $outQuery = PaymentToCustomer::query();
        if ($dateFrom) {
            $outQuery->whereDate('payment_date', '>=', Carbon::parse($dateFrom));
        }
        if ($dateTo) {
            $outQuery->whereDate('payment_date', '<=', Carbon::parse($dateTo));
        }
        $outByMethod = (clone $outQuery)
            ->selectRaw("COALESCE(method, 'cash') as method, SUM(amount) as total")
            ->groupBy('method')
            ->pluck('total', 'method');

        $cashOut = (float) $outByMethod->filter(
            fn ($total, $method) => str_contains((string) $method, 'cash')
        )->sum();
        $mpesaOut = (float) $outByMethod->filter(
            fn ($total, $method) => str_contains((string) $method, 'mpesa')
        )->sum();
        $changeOut = (float) $outByMethod->sum();

        $stats = [
            'total_collected' => round((float) $statQuery->sum('amount') - $changeOut, 2),
            'mpesa_total' => round((float) $statPayments->filter(fn ($p) => str_contains($p->method, 'mpesa'))->sum('amount') - $mpesaOut, 2),
            'cash_total' => round((float) $statPayments->filter(fn ($p) => str_contains($p->method, 'cash'))->sum('amount') - $cashOut, 2),
        ];

        $totalCount = Payment::count();
        $filteredCount = $query->count();

        $transform = function (Payment $payment) {
            $customerName = 'Walk-In / Unknown';
            $payableLabel = 'Unknown Source';

            if ($payment->payable) {
                if (method_exists($payment->payable, 'customer')) {
                    $customerName = $payment->payable->customer->name ?? 'Unknown';
                }

                if ($payment->payable_type === Invoice::class) {
                    $payableLabel = 'Invoice #'.($payment->payable->invoice_number ?? 'N/A');
                } elseif ($payment->payable_type === PosSale::class) {
                    $payableLabel = 'POS #'.($payment->payable->receipt_number ?? 'N/A');
                } elseif ($payment->payable_type === DebtRepayment::class) {
                    $payableLabel = 'Debt Repayment';
                }
            }

            return [
                'id' => $payment->id,
                'transaction_ref' => $payment->transaction_ref ?? $payment->payment_group_id ?? '-',
                'payment_date' => $payment->payment_date->format('Y-m-d'),
                'amount' => (float) $payment->amount,
                'method' => ucfirst($payment->method),
                'status' => $payment->status,
                'customer_name' => $customerName,
                'branch_name' => $payment->branch->name ?? 'N/A',
                'user_name' => $payment->user->name ?? 'System',
                'payable_type_label' => $payableLabel,
            ];
        };

        // 🟢 FIX PAGINATION 'ALL'
        if ($perPage === -1) {
            $all = $query->latest()->get()->map($transform);
            $payments = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [],
            ];
        } else {
            $paginator = $query->latest()->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transform);
            $payments = $paginator;
        }

        return Inertia::render('payments/index', [
            'payments' => $payments,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => $stats,
        ]);
    }

    // --- EXPORTS ---

    public function exportPdf(Payment $payment)
    {
        $payment->load(['payable.customer', 'branch', 'user']);
        $pdf = Pdf::loadView('payments.single-pdf', compact('payment'))->setPaper('a5', 'landscape');

        return $pdf->stream("Receipt_{$payment->transaction_ref}.pdf");
    }

    public function exportExcel(Payment $payment)
    {
        return Excel::download(new class($payment) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\ShouldAutoSize, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $p;

            public function __construct($p)
            {
                $this->p = $p;
            }

            public function collection()
            {
                $customer = $this->p->payable->customer->name ?? 'Walk-in';

                return collect([[
                    $this->p->transaction_ref,
                    $this->p->payment_date->format('Y-m-d'),
                    $this->p->branch->name ?? 'N/A',
                    $customer,
                    ucfirst($this->p->method),
                    $this->p->amount,
                ]]);
            }

            public function headings(): array
            {
                return ['Ref', 'Date', 'Branch', 'Customer', 'Method', 'Amount'];
            }
        }, "Payment_{$payment->id}.xlsx");
    }

    public function bulkExportPDF($ids)
    {
        $idArray = array_filter(explode(',', $ids));
        if (empty($idArray)) {
            return back()->with('error', 'No records.');
        }

        $payments = Payment::whereIn('id', $idArray)
            ->with(['payable.customer', 'branch', 'user'])
            ->latest()
            ->get();

        $pdf = Pdf::loadView('payments.bulk-pdf', compact('payments'))->setPaper('a4', 'landscape');

        return $pdf->download('Payments_Register.pdf');
    }

    public function bulkExportExcel($ids)
    {
        $idArray = array_filter(explode(',', $ids));
        if (empty($idArray)) {
            return back()->with('error', 'No records.');
        }

        $payments = Payment::whereIn('id', $idArray)
            ->with(['payable.customer', 'branch', 'user'])
            ->latest()
            ->get();

        return Excel::download(new class($payments) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\ShouldAutoSize, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $payments;

            public function __construct($payments)
            {
                $this->payments = $payments;
            }

            public function collection()
            {
                return $this->payments->map(fn ($p) => [
                    $p->payment_date ? $p->payment_date->format('Y-m-d') : '-',
                    $p->transaction_ref,
                    $p->branch->name ?? 'N/A',
                    $p->payable->customer->name ?? 'Walk-in',
                    ucfirst($p->method),
                    $p->amount,
                    $p->user->name ?? 'System',
                ]);
            }

            public function headings(): array
            {
                return ['Date', 'Ref', 'Branch', 'Customer', 'Method', 'Amount', 'Received By'];
            }
        }, 'Payments_Register.xlsx');
    }
}
