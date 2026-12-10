<?php

namespace App\Http\Controllers;

use App\Models\AdjustmentReason;
use App\Models\Stock;
use App\Models\StockAdjustmentRequest;
use App\Support\Quantity;
use App\Support\StockLedger;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class StockAdjustmentRequestController extends Controller
{
    /**
     * Display a listing of the Stock Adjustment Requests.
     */
    public function index(Request $request)
    {
        $user = Auth::user();
        $search = $request->input('search');
        $perPage = (int) $request->get('perPage', 10);
        $status = $request->input('status');
        $type = $request->input('type');
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');

        $query = StockAdjustmentRequest::with([
            'product:id,name,sku',
            'branch:id,name',
            'requester:id,name',
            'approver:id,name',
            'reason:id,name',
        ]);

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('status', 'ilike', "%{$search}%")
                    ->orWhere('type', 'ilike', "%{$search}%")
                    ->orWhereHas('product', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%")
                        ->orWhere('sku', 'ilike', "%{$search}%")
                        ->orWhere('barcode', 'ilike', "%{$search}%"))
                    ->orWhereHas('reason', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"));
            });
        }

        if ($status) {
            $query->where('status', $status);
        }

        if ($type) {
            $query->where('type', $type);
        }

        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? \Carbon\Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? \Carbon\Carbon::parse($dateTo)->endOfDay() : null;
            if ($start && $end) {
                $query->whereBetween('created_at', [$start, $end]);
            } elseif ($start) {
                $query->where('created_at', '>=', $start);
            } elseif ($end) {
                $query->where('created_at', '<=', $end);
            }
        }

        $totalCount = StockAdjustmentRequest::count();
        $filteredCount = $query->count();

        $requests = $query
            ->latest()
            ->paginate($perPage)
            ->withQueryString();

        $requests->through(function ($request) use ($user) {
            return [
                'id' => $request->id,
                'status' => $request->status,
                'type' => $request->type,
                'quantity' => $request->quantity,
                'notes' => $request->notes,
                'requested_at' => $request->created_at?->format('Y-m-d H:i:s'),
                'approved_at' => $request->approved_at?->format('Y-m-d H:i:s'),

                'product' => [
                    'id' => $request->product->id,
                    'name' => $request->product->name,
                    'sku' => $request->product->sku,
                ],
                'branch' => [
                    'id' => $request->branch->id,
                    'name' => $request->branch->name,
                ],
                'requester' => [
                    'name' => $request->requester->name,
                ],
                'approver' => [
                    'name' => $request->approver->name ?? 'N/A',
                ],
                'reason' => [
                    'id' => $request->reason->id,
                    'name' => $request->reason->name,
                ],

                // 🔑 Critical for frontend action conditions
                'is_requester' => $request->requested_by_id === $user->id,
            ];
        });
        $stockQuery = Stock::query();

        if (! $user->is_global_user) {
            $stockQuery->where('branch_id', $user->branch_id);
        }

        $productStocks = $stockQuery->select('product_id', 'branch_id', 'current_stock')
            ->get()
            ->groupBy('product_id')
            ->map(function ($items) {
                return $items->pluck('current_stock', 'branch_id');
            });

        return Inertia::render('stocks/stock-adjustment-request', [
            'requests' => $requests,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'status', 'type']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'lookupData' => [
                'branches' => $user->is_global_user
                    ? \App\Models\Branch::holdsStock()->get(['id', 'name'])
                    : \App\Models\Branch::holdsStock()->where('id', $user->branch_id)->get(['id', 'name']),
                'products' => \App\Models\Product::select('id', 'name', 'sku')->get(),
                'adjustmentReasons' => AdjustmentReason::where('is_active', true)->get(['id', 'name']),
                'productStocksArray' => $productStocks->toArray(),
            ],
        ]);

    }

    /**
     * Save as DRAFT (not submitted for approval yet).
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($q) => $q->where('holds_stock', true)->whereNull('deleted_at')
                ),
            ],
            'product_id' => 'required|exists:products,id',
            'adjustment_reason_id' => 'required|exists:adjustment_reasons,id',
            'quantity' => 'required|numeric',
            'notes' => 'nullable|string|max:500',
        ]);

        $user = Auth::user();
        $product = \App\Models\Product::with('unit')->findOrFail($validated['product_id']);
        Quantity::guardProduct($product, $validated['quantity'], 'quantity', $product->name);

        $quantityInput = Quantity::normalize($validated['quantity']);
        if (Quantity::isZero($quantityInput)) {
            return redirect()->back()->withErrors([
                'quantity' => 'Quantity must be more than zero.',
            ]);
        }
        if ($quantityInput < 0) {
            $currentStock = Stock::where('branch_id', $validated['branch_id'])
                ->where('product_id', $validated['product_id'])
                ->value('current_stock') ?? 0;

            $deduction = abs($quantityInput);

            if ($deduction > $currentStock) {
                return redirect()->back()->withErrors([
                    'quantity' => 'Cannot deduct '.Quantity::format($deduction).'. Current stock is only '.Quantity::format($currentStock).'.',
                ]);
            }
        }
        $quantityAdjusted = Quantity::normalize(abs($quantityInput));
        $type = $quantityInput > 0 ? 'in' : 'out';

        try {
            $created = StockAdjustmentRequest::create([
                'branch_id' => $validated['branch_id'],
                'product_id' => $validated['product_id'],
                'requested_by_id' => $user->id,
                'status' => 'draft', // ✅ Now saved as draft
                'type' => $type,
                'quantity' => $quantityAdjusted,
                'adjustment_reason_id' => $validated['adjustment_reason_id'],
                'notes' => $validated['notes'] ?? null,
            ]);

            return redirect()->back()->with(
                'success',
                "Draft request #{$created->id} saved for {$product->name}."
            );

        } catch (\Exception $e) {
            Log::error('Stock Adjustment Draft Save Failed: '.$e->getMessage(), [
                'user_id' => $user->id,
                'input' => $request->all(),
            ]);

            return redirect()->back()->with('error', 'Failed to save draft.');
        }
    }

    /**
     * Submit a DRAFT for approval.
     */
    public function submit(StockAdjustmentRequest $request)
    {
        if ($request->status !== 'draft') {
            return back()->with('error', 'Only draft requests can be submitted.');
        }

        if ($request->requested_by_id !== Auth::id()) {
            return back()->with('error', 'You can only submit your own draft requests.');
        }

        try {
            $request->update(['status' => 'pending_approval']);
            // 🟢 NOTIFY BRANCH MANAGERS
            $this->notifyBranch(
                $request->branch_id,
                'Adjustment Request Pending',
                "Request #{$request->id} submitted by ".Auth::user()->name.'. Please review.',
                route('stock-adjustment-requests.index')
            );

            return back()->with(
                'success',
                "Request #{$request->id} for {$request->product?->name} submitted for approval."
            );
        } catch (\Exception $e) {
            Log::error('Failed to submit request for approval: '.$e->getMessage());

            return back()->with('error', 'Failed to submit request.');
        }
    }

    /**
     * Update a DRAFT request.
     */
    public function update(Request $http, StockAdjustmentRequest $request)
    {
        $adjustmentRequest = $request;

        if ($adjustmentRequest->status !== 'draft') {
            return back()->with('error', 'Only draft requests can be edited.');
        }

        if ($adjustmentRequest->requested_by_id !== Auth::id()) {
            return back()->with('error', 'You can only edit your own draft requests.');
        }

        $validated = $http->validate([
            'branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($q) => $q->where('holds_stock', true)->whereNull('deleted_at')
                ),
            ],
            'product_id' => 'required|exists:products,id',
            'adjustment_reason_id' => 'required|exists:adjustment_reasons,id',
            'quantity' => 'required|numeric',
            'notes' => 'nullable|string|max:500',
        ]);

        $quantityInput = Quantity::normalize($validated['quantity']);
        $product = \App\Models\Product::with('unit')->findOrFail($validated['product_id']);
        Quantity::guardProduct($product, $quantityInput, 'quantity', $product->name);
        if (Quantity::isZero($quantityInput)) {
            return redirect()->back()->withErrors([
                'quantity' => 'Quantity must be more than zero.',
            ]);
        }
        if ($quantityInput < 0) {
            $currentStock = Stock::where('branch_id', $validated['branch_id'])
                ->where('product_id', $validated['product_id'])
                ->value('current_stock') ?? 0;

            if (abs($quantityInput) > $currentStock) {
                return redirect()->back()->withErrors([
                    'quantity' => 'Cannot deduct '.Quantity::format(abs($quantityInput)).'. Current stock is only '.Quantity::format($currentStock).'.',
                ]);
            }
        }
        $quantityAdjusted = Quantity::normalize(abs($quantityInput));
        $type = $quantityInput > 0 ? 'in' : 'out';

        try {
            $adjustmentRequest->update([
                'branch_id' => $validated['branch_id'],
                'product_id' => $validated['product_id'],
                'type' => $type,
                'quantity' => $quantityAdjusted,
                'adjustment_reason_id' => $validated['adjustment_reason_id'],
                'notes' => $validated['notes'] ?? null,
            ]);

            return back()->with(
                'success',
                "Draft request #{$adjustmentRequest->id} updated for {$product->name} at {$adjustmentRequest->branch?->name}."
            );

        } catch (\Exception $e) {
            Log::error('Failed to update draft: '.$e->getMessage());

            return back()->with('error', 'Failed to update draft.');
        }
    }

    /**
     * Delete a DRAFT request.
     */
    public function destroy($id) // 🟢 Change argument to $id
    {
        // 1. Explicitly find the record or fail (404)
        $adjustmentRequest = StockAdjustmentRequest::findOrFail($id);

        // 2. Status Check
        if ($adjustmentRequest->status !== 'draft') {
            return back()->with('error', 'Only draft requests can be deleted.');
        }

        // 3. Ownership Check
        if ($adjustmentRequest->requested_by_id !== Auth::id()) {
            return back()->with('error', 'You can only delete your own draft requests.');
        }

        try {
            // 4. Perform Delete
            $adjustmentRequest->delete();

            return back()->with(
                'success',
                "Draft request #{$adjustmentRequest->id} for {$adjustmentRequest->product?->name} deleted."
            );

        } catch (\Exception $e) {
            Log::error('Failed to delete draft: '.$e->getMessage());

            return back()->with('error', 'Failed to delete draft.');
        }
    }

    /**
     * Approve a pending request (existing logic preserved).
     */
    public function approve(StockAdjustmentRequest $request)
    {
        if ($request->status !== 'pending_approval') {
            return back()->with('error', 'Only pending requests can be approved.');
        }

        // 🛑 Add authorization check here later (e.g., policy)
        // $this->authorize('approve', $request);

        DB::beginTransaction();
        try {
            $this->applyAdjustmentAndAudit($request, Auth::id());

            $request->update([
                'status' => 'approved',
                'approved_by_id' => Auth::id(),
                'approved_at' => Carbon::now(),
            ]);

            DB::commit();

            // 🟢 NOTIFY REQUESTER (Confirmation)
            // Note: We use the requester's user ID if possible, or just notify the whole branch
            $this->notifyBranch(
                $request->branch_id,
                'Request Approved',
                "Adjustment Request #{$request->id} was APPROVED. Stock updated.",
                route('stock-adjustment-requests.index')
            );

            return back()->with(
                'success',
                "Request #{$request->id} approved — {$request->quantity} units of {$request->product?->name} updated at {$request->branch?->name}."
            );

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Stock Adjustment Approval Failed: '.$e->getMessage(), [
                'request_id' => $request->id,
            ]);

            if (str_contains($e->getMessage(), 'Insufficient stock')) {
                $request->update(['status' => 'rejected', 'approved_by_id' => Auth::id(), 'approved_at' => Carbon::now()]);

                return back()->with('error', $e->getMessage());
            }

            return back()->with('error', 'Failed to approve adjustment request.');
        }
    }

    /**
     * Reject a pending request (existing logic preserved).
     */
    public function reject(StockAdjustmentRequest $request)
    {
        if ($request->status !== 'pending_approval') {
            return back()->with('error', 'Only pending requests can be rejected.');
        }

        // 🛑 Add authorization check here later
        // $this->authorize('reject', $request);

        try {
            $request->update([
                'status' => 'rejected',
                'approved_by_id' => Auth::id(),
                'approved_at' => Carbon::now(),
            ]);

            // 🟢 NOTIFY REQUESTER (Rejection)
            $this->notifyBranch(
                $request->branch_id,
                'Request Rejected',
                "Adjustment Request #{$request->id} was REJECTED by ".Auth::user()->name,
                route('stock-adjustment-requests.index')
            );

            return back()->with(
                'success',
                "Request #{$request->id} for {$request->product?->name} rejected."
            );

        } catch (\Exception $e) {
            Log::error('Stock Adjustment Rejection Failed: '.$e->getMessage());

            return back()->with('error', 'Failed to reject adjustment request.');
        }
    }

    /**
     * Apply stock change and audit (existing logic preserved).
     */
    private function applyAdjustmentAndAudit(StockAdjustmentRequest $adjustmentRequest, int $approverId)
    {
        StockLedger::post(
            (int) $adjustmentRequest->product_id,
            (int) $adjustmentRequest->branch_id,
            $adjustmentRequest->type === 'in' ? Quantity::normalize($adjustmentRequest->quantity) : -1 * Quantity::normalize($adjustmentRequest->quantity),
            StockLedger::ADJUSTMENT_REQUEST,
            $adjustmentRequest,
            $adjustmentRequest->adjustment_reason_id,
            'Approved Request ID '.$adjustmentRequest->id.': '.$adjustmentRequest->notes,
            $approverId,
        );
    }

    public function exportSinglePdf($id)
    {
        $adjustmentRequest = StockAdjustmentRequest::findOrFail($id);
        // Eager load relationships
        $adjustmentRequest->load(['product', 'branch', 'requester', 'approver', 'reason']);

        $pdf = Pdf::loadView('stock-adjustment-requests.single-pdf', compact('adjustmentRequest'))
            ->setPaper('a4', 'portrait');

        return $pdf->stream("adjustment_request_{$adjustmentRequest->id}.pdf");
    }

    public function exportSingleExcel($id)
    {
        $adjustmentRequest = StockAdjustmentRequest::findOrFail($id);
        $adjustmentRequest->load(['product', 'branch', 'requester', 'approver', 'reason']);

        return Excel::download(
            new class($adjustmentRequest) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $req;

                public function __construct($req)
                {
                    $this->req = $req;
                }

                public function collection()
                {
                    return collect([[
                        'ID' => $this->req->id,
                        'Branch' => $this->req->branch->name ?? 'N/A',
                        'Product' => $this->req->product->name ?? 'N/A',
                        'Type' => Str::upper($this->req->type),
                        'Quantity' => $this->req->quantity,
                        'Reason' => $this->req->reason->name ?? 'N/A',
                        'Status' => Str::title(str_replace('_', ' ', $this->req->status)),
                        'Requested By' => $this->req->requester->name ?? 'N/A',
                        'Date Requested' => $this->req->created_at->format('d M Y H:i'),
                        'Approver' => $this->req->approver->name ?? '—',
                        'Date Approved' => $this->req->approved_at ? $this->req->approved_at->format('d M Y H:i') : '—',
                        'Notes' => $this->req->notes,
                    ]]);
                }

                public function headings(): array
                {
                    return ['ID', 'Branch', 'Product', 'Type', 'Quantity', 'Reason', 'Status', 'Requested By', 'Date Requested', 'Approver', 'Date Approved', 'Notes'];
                }
            },
            "adjustment_request_{$adjustmentRequest->id}.xlsx"
        );
    }

    /**
     * Export Bulk Requests to PDF
     */
    public function bulkExportPDF(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $requests = StockAdjustmentRequest::whereIn('id', $ids)
            ->with(['product', 'branch', 'requester', 'approver', 'reason'])
            ->latest()
            ->get();

        if ($requests->isEmpty()) {
            return back()->with('error', 'No requests selected for export.');
        }

        $pdf = Pdf::loadView('stock-adjustment-requests.bulk-pdf', compact('requests'))
            ->setPaper('a4', 'portrait');

        return $pdf->download('stock_adjustment_export.pdf');
    }

    /**
     * Export Bulk Requests to Excel
     */
    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $requests = StockAdjustmentRequest::whereIn('id', $ids)
            ->with(['product', 'branch', 'requester', 'approver', 'reason'])
            ->latest()
            ->get();

        if ($requests->isEmpty()) {
            return back()->with('error', 'No requests selected for export.');
        }

        return Excel::download(
            new class($requests) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $requests;

                public function __construct($requests)
                {
                    $this->requests = $requests;
                }

                public function collection()
                {
                    return $this->requests->map(fn ($req) => [
                        'ID' => $req->id,
                        'Branch' => $req->branch->name ?? 'N/A',
                        'Product' => $req->product->name ?? 'N/A',
                        'Type' => Str::upper($req->type),
                        'Quantity' => $req->quantity,
                        'Reason' => $req->reason->name ?? 'N/A',
                        'Status' => Str::title(str_replace('_', ' ', $req->status)),
                        'Requested By' => $req->requester->name ?? 'N/A',
                        'Date Requested' => $req->created_at->format('d M Y H:i'),
                        'Approver' => $req->approver->name ?? '—',
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'Branch', 'Product', 'Type', 'Quantity', 'Reason', 'Status', 'Requested By', 'Date Requested', 'Approver'];
                }
            },
            'stock_adjustment_export.xlsx'
        );
    }
}
