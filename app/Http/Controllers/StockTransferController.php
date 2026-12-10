<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\DockBooking;
use App\Models\Product;
use App\Models\Stock;
use App\Models\StockTransfer;
use App\Models\StockTransferItem;
use App\Models\Vehicle;
use App\Models\VehicleAssignment;
use App\Support\DocumentNumber;
use App\Support\ExpenseLedger;
use App\Support\Quantity;
use App\Support\StockLedger;
use App\Support\WarehouseScope;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel; // Assuming Stock model exists for live stock updates

class StockTransferController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        // Pack branches dispatch from the warehousing board; the standalone
        // register is only kept alive for branches still outside a pack.
        if (WarehouseScope::replacesTransferScreens($request->user())) {
            return redirect('/warehousing?tab=dispatch');
        }

        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');

        $query = StockTransfer::with([
            'sourceBranch',
            'destinationBranch',
            'user',
            'items.product',
            'items.product.unit',
            'approvedBy',
            'receivedBy',
            'assignedToUser',
            'driver:id,name',
            'vehicle:id,name,plate_number',
        ]);

        // Apply Search Filter (unchanged)
        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('reference', 'ilike', "%{$search}%")
                    ->orWhere('status', 'ilike', "%{$search}%")
                    ->orWhereHas('sourceBranch', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                    ->orWhereHas('destinationBranch', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"));
            });
        }

        // Apply Date Range Filter (unchanged)
        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            if ($start && $end) {
                $query->whereBetween('transfer_date', [$start, $end]);
            } elseif ($start) {
                $query->whereDate('transfer_date', '>=', $start);
            } elseif ($end) {
                $query->whereDate('transfer_date', '<=', $end);
            }
        }

        // 🔑 EXISTING LOOKUP DATA (unchanged)
        $branches = Branch::withoutGlobalScopes()->holdsStock()->get(['id', 'name']);
        $products = Product::with('unit:id,name,code,sold_by')
            ->get(['id', 'name', 'sku', 'unit_id'])
            ->map(fn (Product $product) => [
                'id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'unit' => $product->unit ? [
                    'name' => $product->unit->name,
                    'code' => $product->unit->code,
                    'sold_by' => $product->unit->sold_by,
                ] : null,
            ])
            ->values();
        $productStocks = Stock::select('product_id', 'branch_id', 'current_stock')
            ->get()
            ->groupBy('product_id')
            ->map(fn ($stocks) => $stocks->keyBy('branch_id')->map(fn ($stock) => (float) $stock->current_stock));
        $productStocksArray = $productStocks->toArray();

        // 🔑 NEW: Delivery Lookup Data
        $deliveryUsers = \App\Models\User::whereHas('roles', function ($query) {
            $query->where('name', 'delivery');
        })->get(['id', 'name']);
        $deliveryTypes = [
            ['id' => 'internal', 'name' => 'Internal Delivery (Our Vehicle)'],
            ['id' => 'external', 'name' => 'External Carrier (e.g., Uber, DHL)'],
        ];
        $deliveryVehicles = Vehicle::query()
            ->visibleTo($request->user())
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'plate_number'])
            ->map(fn (Vehicle $vehicle) => [
                'id' => $vehicle->id,
                'name' => trim($vehicle->name.' ('.$vehicle->plate_number.')'),
            ])
            ->values();
        $deliveryPaymentTimings = [
            ['id' => StockTransfer::TIMING_BEFORE_DEPARTURE, 'name' => 'Before departure'],
            ['id' => StockTransfer::TIMING_ON_ARRIVAL, 'name' => 'On arrival'],
        ];

        $totalCount = StockTransfer::count();
        $filteredCount = $query->count();

        // 🟢 NEW: Calculate KPI Stats (Global Counts)
        $pendingApproval = StockTransfer::where('approved_status', 'pending')
            ->where('status', '!=', 'draft') // Exclude drafts, only count submitted ones
            ->count();

        $inTransit = StockTransfer::where('status', 'sent')->count();

        $completed = StockTransfer::where('status', 'received')->count();

        $stats = [
            'pending_approval' => $pendingApproval,
            'in_transit' => $inTransit,
            'completed' => $completed,
        ];

        // 🔑 TRANSFORM (unchanged)
        $transform = function (StockTransfer $transfer) {
            return [
                'id' => $transfer->id,
                'source_branch' => $transfer->sourceBranch->name ?? 'N/A',
                'destination_branch' => $transfer->destinationBranch->name ?? 'N/A',
                'source_branch_id' => $transfer->source_branch_id,
                'destination_branch_id' => $transfer->destination_branch_id,
                'reference' => $transfer->reference,
                'status' => $transfer->status,
                'user_name' => $transfer->user->name ?? 'N/A',
                'transfer_date' => $transfer->transfer_date?->format('Y-m-d'),
                'created_at' => $transfer->created_at?->format('d M Y H:i'),
                'approved_status' => $transfer->approved_status ?? 'pending',
                'approved_by' => $transfer->approvedBy?->name,
                'approved_at' => $transfer->approved_at?->format('Y-m-d'),
                'received_by' => $transfer->receivedBy?->name,
                'received_at' => $transfer->received_at?->format('Y-m-d'),
                'delivery_type' => $transfer->delivery_type,
                'assigned_to_user_name' => $transfer->assignedToUser?->name,
                'assigned_to_user_id' => $transfer->assigned_to_user_id,
                'driver_id' => $transfer->driver_id,
                'driver_name' => $transfer->driver?->name,
                'carrier_name' => $transfer->carrier_name,
                'contact_number' => $transfer->contact_number,
                'tracking_reference' => $transfer->tracking_reference,
                'delivery_time' => $transfer->delivery_time?->format('Y-m-d'),
                'vehicle_id' => $transfer->vehicle_id,
                'vehicle_name' => $transfer->vehicle
                    ? trim($transfer->vehicle->name.' ('.$transfer->vehicle->plate_number.')')
                    : null,
                'delivery_cost' => $transfer->delivery_cost === null ? null : (float) $transfer->delivery_cost,
                'delivery_cost_paid' => (bool) $transfer->delivery_cost_paid,
                'delivery_payment_timing' => $transfer->delivery_payment_timing,
                'delivery_payment_timing_label' => StockTransfer::timingLabel($transfer->delivery_payment_timing),
                'items' => $transfer->items->map(fn ($item) => [
                    'product_id' => $item->product_id,
                    'quantity' => Quantity::normalize($item->quantity),
                    'product_name' => $item->product->name ?? 'Deleted Product',
                    'product_sku' => $item->product->sku ?? 'N/A',
                    'unit_code' => $item->product?->unit?->code,
                ])->toArray(),
            ];
        };

        // 🔑 FETCH DATA (unchanged)
        if ($perPage === -1) {
            $all = $query->latest('created_at')->get()->map($transform);
            $transfers = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [],
            ];
        } else {
            $paginator = $query->latest('created_at')->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transform);
            $transfers = $paginator;
        }

        // 🔑 DEBUG LOG (unchanged)
        if (! empty($transfers['data'] ?? $transfers->items())) {
            $firstTransfer = ($perPage === -1)
                ? ($transfers['data'][0] ?? null)
                : ($transfers->items()[0] ?? null);

            if ($firstTransfer) {
                \Log::info('✅ TRANSFER AUDIT DATA SENT TO FRONTEND (First Record)', [
                    'id' => $firstTransfer['id'],
                    'reference' => $firstTransfer['reference'],
                    'status' => $firstTransfer['status'],
                    'approved_status' => $firstTransfer['approved_status'],
                    'approved_by' => $firstTransfer['approved_by'] ?? 'NULL',
                    'approved_at' => $firstTransfer['approved_at'] ?? 'NULL',
                    'received_by' => $firstTransfer['received_by'] ?? 'NULL',
                    'received_at' => $firstTransfer['received_at'] ?? 'NULL',
                    'user_name' => $firstTransfer['user_name'],
                ]);
            }
        }

        return Inertia::render('stocktransfers/index', [
            'transfers' => $transfers,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'lookupData' => compact(
                'branches',
                'products',
                'productStocksArray',
                'deliveryUsers',   // 🔑 NEW
                'deliveryTypes',   // 🔑 NEW
                'deliveryVehicles',
                'deliveryPaymentTimings',
            ),
            'stats' => $stats,
        ]);
    }

    /**
     * Store a newly created resource in storage (Status: Draft, Approved: Pending).
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'source_branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($q) => $q->where('holds_stock', true)->whereNull('deleted_at')
                ),
                'different:destination_branch_id',
            ],
            'destination_branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($q) => $q->where('holds_stock', true)->whereNull('deleted_at')
                ),
            ],
            'transfer_date' => 'required|date',
            // 'reference' => 'nullable|string|max:100',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|numeric|min:0.001',
        ]);

        $this->assertQuantities($validated['items']);
        $this->assertSourceStock((int) $validated['source_branch_id'], $validated['items']);

        DB::beginTransaction();
        try {
            $reference = DocumentNumber::next('TR', 'stock_transfers', 'reference', withYear: false);

            $transfer = StockTransfer::create([
                'source_branch_id' => $validated['source_branch_id'],
                'destination_branch_id' => $validated['destination_branch_id'],
                'transfer_date' => $validated['transfer_date'],
                'reference' => $reference,
                'notes' => $validated['notes'] ?? null,
                'user_id' => Auth::id(),
                'status' => 'draft',             // Primary Status
                'approved_status' => 'pending',  // Secondary Status
            ]);

            $itemsToAttach = [];
            foreach ($validated['items'] as $item) {
                $itemsToAttach[] = new StockTransferItem($item);
            }
            $transfer->items()->saveMany($itemsToAttach);

            // The warehousing board runs create -> send -> receive: an operator
            // with warehouse access drafts and clears the transfer in one step.
            $autoApprove = $request->boolean('auto_approve') && $request->user()->can('access-warehousing');

            if ($autoApprove) {
                $transfer->update([
                    'status' => 'accepted',
                    'approved_status' => 'approved',
                    'approved_by_id' => Auth::id(),
                    'approved_at' => now(),
                ]);
            }

            DB::commit();
            Log::info("Transfer #{$transfer->id} created in ".($autoApprove ? 'ACCEPTED' : 'DRAFT').' state.', ['user_id' => Auth::id()]);

            if ($request->boolean('from_warehousing')) {
                return redirect('/warehousing?tab=dispatch&branch='.$validated['source_branch_id'])
                    ->with('flash.success', 'Dispatch created. Add delivery details to send it.');
            }

            return redirect()->route('stock-transfers.index')->with(
                'flash.success',
                $autoApprove
                    ? 'Stock Transfer created and approved, ready to send.'
                    : 'Stock Transfer request created in DRAFT status.'
            );

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Stock Transfer Creation Failed: '.$e->getMessage());

            return back()->with('flash.error', 'Failed to create transfer: '.$e->getMessage());
        }
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, StockTransfer $stockTransfer)
    {
        // 🛑 FIX: Only DRAFT transfers can be updated.
        if ($stockTransfer->status !== 'draft') {
            return back()->with('flash.error', "Cannot update a transfer in the {$stockTransfer->status} status. Only DRAFT transfers are editable.");
        }

        $validated = $request->validate([
            'source_branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($q) => $q->where('holds_stock', true)->whereNull('deleted_at')
                ),
                Rule::notIn([$request->destination_branch_id]),
            ],
            'destination_branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($q) => $q->where('holds_stock', true)->whereNull('deleted_at')
                ),
            ],
            'transfer_date' => 'required|date',
            // 'reference' => 'nullable|string|max:100',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|numeric|min:0.001',
        ]);

        $this->assertQuantities($validated['items']);
        $this->assertSourceStock((int) $validated['source_branch_id'], $validated['items']);

        DB::beginTransaction();
        try {
            // Status remains DRAFT, but reset approval status on edit
            $stockTransfer->update(array_merge($validated, [
                'approved_status' => 'pending',
                'reference' => $stockTransfer->reference, // ✅ Keep original
            ]));
            $stockTransfer->items()->delete();

            $itemsToAttach = [];
            foreach ($validated['items'] as $item) {
                $itemsToAttach[] = new StockTransferItem($item);
            }
            $stockTransfer->items()->saveMany($itemsToAttach);

            DB::commit();

            return back()->with('flash.success', 'Stock Transfer updated successfully. Approval status reset to pending.');

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Stock Transfer Update Failed: '.$e->getMessage());

            return back()->with('flash.error', 'Failed to update transfer: '.$e->getMessage());
        }
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(StockTransfer $stockTransfer)
    {
        // 🛑 FIX: Cannot delete if SENT or RECEIVED (irrespective of approval status)
        if (in_array($stockTransfer->status, ['sent', 'received'])) {
            return back()->with('flash.error', "Cannot delete a transfer in the {$stockTransfer->status} status.");
        }

        ExpenseLedger::forget('stock_transfer', (int) $stockTransfer->id);
        $stockTransfer->delete();

        return back()->with('flash.success', 'Stock Transfer deleted successfully.');
    }

    /**
     * Delete several transfers at once, skipping any that already left the warehouse.
     */
    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);

        if (empty($ids)) {
            return back()->with('flash.error', 'No transfers selected.');
        }

        $transfers = StockTransfer::whereIn('id', $ids)->get();
        $deleted = 0;
        $blocked = [];

        foreach ($transfers as $transfer) {
            if (in_array($transfer->status, ['sent', 'received'], true)) {
                $blocked[] = $transfer->reference;

                continue;
            }

            ExpenseLedger::forget('stock_transfer', (int) $transfer->id);
            $transfer->delete();
            $deleted++;
        }

        if ($blocked !== []) {
            return back()->with(
                'flash.warning',
                $deleted.' deleted. Skipped because stock already moved: '.implode(', ', $blocked).'.'
            );
        }

        return back()->with('flash.success', $deleted.' stock transfer'.($deleted === 1 ? '' : 's').' deleted.');
    }

    // --- 🟢 NEW WORKFLOW ACTIONS ---

    /**
     * API endpoint to change the transfer status from DRAFT to INITIATED.
     * Locks the transfer for review.
     */
    final public function initiate(StockTransfer $stockTransfer)
    {
        Log::info('--- Transfer INITIATE Attempt ---', ['transfer_id' => $stockTransfer->id, 'current_status' => $stockTransfer->status, 'user_id' => Auth::id()]);

        if ($stockTransfer->status !== 'draft') {
            Log::warning('Initiate Rejected: Status is not DRAFT.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'Only DRAFT transfers can be initiated for review.');
        }

        DB::beginTransaction();
        try {
            // Primary status goes from 'draft' to 'initiated', approved_status remains 'pending'
            $stockTransfer->update(['status' => 'initiated']);

            DB::commit();
            // 🟢 NOTIFY SOURCE BRANCH (Management)
            $this->notifyBranch(
                $stockTransfer->source_branch_id,
                'Transfer Review Pending',
                "Transfer #{$stockTransfer->reference} initiated by ".Auth::user()->name.'. Waiting for approval.',
                route('stock-transfers.index')
            );

            Log::info("Transfer #{$stockTransfer->id} successfully initiated for review.", ['user_id' => Auth::id()]);

            return back()->with('flash.success', "Transfer #{$stockTransfer->id} submitted for review (Status: INITIATED).");

        } catch (\Throwable $e) {
            DB::rollBack();
            Log::error('Stock Transfer Initiate Failed: '.$e->getMessage(), ['file' => $e->getFile(), 'line' => $e->getLine()]);

            return back()->with('flash.error', 'Failed to initiate transfer: '.$e->getMessage());
        }
    }

    /**
     * API endpoint to ACCEPT/APPROVE the transfer.
     */
    final public function approve(StockTransfer $stockTransfer)
    {
        Log::info('--- Transfer APPROVE/ACCEPT Attempt ---', [
            'transfer_id' => $stockTransfer->id,
            'current_status' => $stockTransfer->status,
            'current_approved_status' => $stockTransfer->approved_status,
            'user_id' => Auth::id(),
        ]);

        // 🛑 FIX: Must be INITIATED and PENDING
        if ($stockTransfer->status !== 'initiated' || $stockTransfer->approved_status !== 'pending') {
            Log::warning('Approve Rejected: Not in INITIATED/PENDING state.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'This transfer cannot be approved in its current state. It must be INITIATED and PENDING.');
        }

        DB::beginTransaction();
        try {
            $stockTransfer->update([
                'status' => 'accepted',        // 🟢 PRIMARY: Flow control moves to ACCEPTED (ready for send)
                'approved_status' => 'approved', // 🟢 SECONDARY: Audit control is APPROVED
                'approved_by_id' => Auth::id(),
                'approved_at' => now(),
            ]);

            DB::commit();

            // 🟢 NOTIFY SOURCE BRANCH (Warehouse/Staff)
            $this->notifyBranch(
                $stockTransfer->source_branch_id,
                'Transfer Approved',
                "Transfer #{$stockTransfer->reference} has been approved. Ready to Send.",
                route('stock-transfers.index')
            );

            Log::info("Transfer #{$stockTransfer->id} accepted/approved. Ready to send.", ['user_id' => Auth::id()]);

            return back()->with('flash.success', "Transfer #{$stockTransfer->id} accepted successfully! Ready for dispatch.");

        } catch (\Throwable $e) {
            DB::rollBack();
            Log::error('Stock Transfer Acceptance/Approval Failed: '.$e->getMessage(), ['file' => $e->getFile(), 'line' => $e->getLine()]);

            return back()->with('flash.error', 'Failed to accept transfer: '.$e->getMessage());
        }
    }

    /**
     * API endpoint to DENY/REJECT the transfer.
     */
    final public function reject(StockTransfer $stockTransfer)
    {
        Log::info('--- Transfer REJECT/DENY Attempt ---', [
            'transfer_id' => $stockTransfer->id,
            'current_status' => $stockTransfer->status,
            'current_approved_status' => $stockTransfer->approved_status,
            'user_id' => Auth::id(),
        ]);

        // 🛑 FIX: Must be INITIATED and PENDING
        if ($stockTransfer->status !== 'initiated' || $stockTransfer->approved_status !== 'pending') {
            Log::warning('Reject Rejected: Not in INITIATED/PENDING state.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'This transfer cannot be denied in its current state. It must be INITIATED and PENDING.');
        }

        DB::beginTransaction();
        try {
            $stockTransfer->update([
                'status' => 'denied',        // 🟢 PRIMARY: Flow control moves to DENIED (terminal state)
                'approved_status' => 'rejected', // 🟢 SECONDARY: Audit control is REJECTED
                'approved_by_id' => Auth::id(),
                'approved_at' => now(),
                // No need to revert to draft, DENIED is a final state unless cloned
            ]);

            DB::commit();

            $this->notifyBranch(
                $stockTransfer->source_branch_id,
                'Transfer Rejected',
                "Transfer #{$stockTransfer->reference} was rejected by ".Auth::user()->name,
                route('stock-transfers.index')
            );

            Log::info("Transfer #{$stockTransfer->id} denied/rejected. Flow stopped.", ['user_id' => Auth::id()]);

            return back()->with('flash.success', "Transfer #{$stockTransfer->id} denied. Transfer flow stopped.");

        } catch (\Throwable $e) {
            DB::rollBack();
            Log::error('Stock Transfer Denial/Rejection Failed: '.$e->getMessage(), ['file' => $e->getFile(), 'line' => $e->getLine()]);

            return back()->with('flash.error', 'Failed to deny transfer: '.$e->getMessage());
        }
    }

    /**
     * API endpoint to change the transfer status to 'sent' and commit stock OUT from source.
     */
    /**
     * API endpoint to change the transfer status to 'sent', commit stock OUT from source,
     * and record delivery information.
     */
    final public function send(Request $request, StockTransfer $stockTransfer)
    {
        Log::info('--- Stock Transfer SEND Attempt ---', [
            'transfer_id' => $stockTransfer->id,
            'current_status' => $stockTransfer->status,
            'user_id' => Auth::id(),
        ]);

        // Pre-checks (Unchanged)
        if ($stockTransfer->status !== 'accepted') {
            Log::warning('Send Rejected: Primary status is not ACCEPTED.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'This transfer must be ACCEPTED before it can be sent.');
        }
        if ($stockTransfer->approved_status !== 'approved') {
            Log::warning('Send Rejected: Secondary status is not APPROVED.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'Internal error: Transfer flow status ACCEPTED but audit status not APPROVED.');
        }

        // Branches that run bins prepare loads with a pick list and a packing
        // checklist on the warehousing board; without both, sending is refused.
        $stockTransfer->loadMissing('sourceBranch');
        if ($stockTransfer->sourceBranch?->hasWarehouseFeature('bins') && ! $stockTransfer->isPickPacked()) {
            Log::warning('Send Rejected: Load not picked and packed.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'Pick and pack this load on the warehousing Dispatch tab before sending it.');
        }

        $this->assertSourceStock(
            $stockTransfer->source_branch_id,
            $stockTransfer->items()->get(['product_id', 'quantity'])->toArray(),
        );

        // 🟢 NEW: Validate and extract delivery data
        $deliveryType = $request->input('delivery_type');
        $assignedToUserId = $request->input('assigned_to_user_id');
        $carrierName = $request->input('carrier_name');
        $contactNumber = $request->input('contact_number');
        $trackingReference = $request->input('tracking_reference');
        $deliveryTime = $request->input('delivery_time');

        $delivery = $request->validate([
            'vehicle_id' => ['nullable', 'integer'],
            'delivery_cost' => ['nullable', 'numeric', 'min:0', 'max:9999999999.99'],
            'delivery_cost_paid' => ['nullable', 'boolean'],
            'delivery_payment_timing' => ['nullable', Rule::in(StockTransfer::PAYMENT_TIMINGS)],
        ]);

        // 🟢 Validation: delivery_type is required
        if (! in_array($deliveryType, ['internal', 'external'])) {
            Log::warning('Send Rejected: Invalid delivery type.', ['transfer_id' => $stockTransfer->id, 'delivery_type' => $deliveryType]);

            return back()->with('flash.error', 'Please select a valid delivery method.');
        }

        // 🟢 Validation: Internal needs a delivery staff login or a fleet vehicle
        if ($deliveryType === 'internal' && empty($assignedToUserId) && empty($delivery['vehicle_id'])) {
            Log::warning('Send Rejected: Internal delivery missing driver.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'Pick a fleet vehicle or assign a delivery staff member for internal delivery.');
        }

        // 🟢 Validation: External requires carrier name
        if ($deliveryType === 'external' && empty($carrierName)) {
            Log::warning('Send Rejected: External delivery missing carrier.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'Please enter the carrier name for external delivery.');
        }

        // 🟢 Validate the delivery login when one is named (the board sends
        // with a fleet vehicle only, so this stays optional).
        if ($deliveryType === 'internal' && ! empty($assignedToUserId)) {
            $deliveryUser = \App\Models\User::find($assignedToUserId);
            if (! $deliveryUser || ! $deliveryUser->hasRole('delivery')) {
                Log::warning('Send Rejected: Invalid or unauthorized delivery user.', [
                    'transfer_id' => $stockTransfer->id,
                    'user_id' => $assignedToUserId,
                ]);

                return back()->with('flash.error', 'Selected driver is not authorized for deliveries.');
            }
        }

        // Internal dispatches may name the fleet vehicle that made the trip; the
        // delivery cost itself comes from that vehicle's fuel log for the day.
        $vehicle = null;

        if ($deliveryType === 'internal' && ! empty($delivery['vehicle_id'])) {
            $vehicle = Vehicle::query()
                ->visibleTo(Auth::user())
                ->whereKey($delivery['vehicle_id'])
                ->first();

            if (! $vehicle
                || ! $vehicle->is_active
                || ($vehicle->branch_id !== null && (int) $vehicle->branch_id !== (int) $stockTransfer->source_branch_id)) {
                return back()->with('flash.error', 'Pick an active vehicle from the company fleet or the source branch.');
            }
        }

        // The fleet driver who has the vehicle booked for the delivery day
        // vouches for this dispatch; without one the run cannot be tracked.
        $fleetDriverId = null;

        if ($deliveryType === 'internal' && $vehicle) {
            $dispatchDate = $deliveryTime
                ? Carbon::parse($deliveryTime)->toDateString()
                : $stockTransfer->transfer_date?->toDateString();

            $assignment = VehicleAssignment::query()
                ->where('vehicle_id', $vehicle->id)
                ->whereDate('assignment_date', $dispatchDate)
                ->first();

            if (! $assignment) {
                return back()->with('flash.error', 'No fleet driver is assigned to this vehicle on '.Carbon::parse($dispatchDate)->format('d M Y').'. Assign one on the Fleet screen first.');
            }

            $fleetDriverId = $assignment->driver_id;
        }

        $externalCost = null;
        $externalTiming = null;

        if ($deliveryType === 'external') {
            $externalCost = isset($delivery['delivery_cost'])
                ? round((float) $delivery['delivery_cost'], 2)
                : null;

            if ($externalCost !== null && $externalCost > 0) {
                if (empty($delivery['delivery_payment_timing'])) {
                    return back()->with('flash.error', 'Choose when the carrier is paid: before departure or on arrival.');
                }

                $externalTiming = $delivery['delivery_payment_timing'];
            }
        }

        $stockTransfer->load('items.product');
        $user = Auth::user();

        // The seeder ships "Transfer In"/"Transfer Out"; a bare "Transfer" reason is
        // created on demand so the workflow also works on a freshly seeded install.
        $transferReason = \App\Models\AdjustmentReason::firstOrCreate(
            ['name' => 'Transfer'],
            ['name' => 'Transfer', 'slug' => 'transfer', 'description' => 'Stock movement between branches.']
        );
        $adjustmentReasonId = $transferReason->id;

        if (! $adjustmentReasonId) {
            Log::error('Transfer reason "Transfer" not found.');

            return back()->with('flash.error', 'Critical: Stock Adjustment Reason "Transfer" not found. Cannot proceed.');
        }

        DB::beginTransaction();
        try {
            Log::debug('Checkpoint 2: Entering DB Transaction.');

            // Two operators can hit Send on the same transfer; the row lock and
            // status re-check make the second one a no-op instead of a second
            // stock deduction.
            $stockTransfer = StockTransfer::whereKey($stockTransfer->id)->lockForUpdate()->firstOrFail();

            if ($stockTransfer->status !== 'accepted') {
                DB::rollBack();

                return back()->with('flash.error', 'This transfer has already been sent.');
            }

            // 1. Commit Stock Adjustment OUT for the Source Branch and Update Stock
            foreach ($stockTransfer->items as $item) {
                try {
                    StockLedger::post(
                        (int) $item->product_id,
                        (int) $stockTransfer->source_branch_id,
                        -1 * Quantity::normalize($item->quantity),
                        StockLedger::TRANSFER_OUT,
                        $stockTransfer,
                        $adjustmentReasonId,
                        "Stock Transfer OUT (Reference: {$stockTransfer->reference})",
                        $user->id,
                        $stockTransfer->id,
                    );
                } catch (\RuntimeException $e) {
                    DB::rollBack();
                    Log::error('Send Failed: Stock rejected (Rolled Back).', [
                        'product_id' => $item->product_id,
                        'reason' => $e->getMessage(),
                    ]);

                    return back()->with('flash.error', $e->getMessage().' Transfer cancelled.');
                }
            }

            // 2. 🟢 UPDATE TRANSFER WITH DELIVERY INFO AND STATUS
            $stockTransfer->update([
                'status' => 'sent',
                'delivery_type' => $deliveryType,
                'assigned_to_user_id' => $deliveryType === 'internal' ? ($assignedToUserId ?: null) : null,
                'driver_id' => $fleetDriverId,
                'carrier_name' => $deliveryType === 'external' ? $carrierName : null,
                'contact_number' => $deliveryType === 'external' ? $contactNumber : null,
                'tracking_reference' => $deliveryType === 'external' ? $trackingReference : null,
                'delivery_time' => $deliveryTime ? \Carbon\Carbon::parse($deliveryTime) : null,
                'vehicle_id' => $deliveryType === 'internal' ? $vehicle?->id : null,
                'delivery_cost' => $externalCost,
                'delivery_cost_paid' => $externalCost !== null && $externalCost > 0 && (bool) ($delivery['delivery_cost_paid'] ?? false),
                'delivery_payment_timing' => $externalTiming,
            ]);

            ExpenseLedger::syncStockTransfer($stockTransfer);

            DB::commit();
            // 🟢 1. NOTIFY SOURCE (Confirmation)
            $this->notifyBranch(
                $stockTransfer->source_branch_id,
                'Transfer Dispatched',
                "Transfer #{$stockTransfer->reference} marked as SENT.",
                route('stock-transfers.index')
            );

            // 🟢 2. NOTIFY DESTINATION (Alert Incoming)
            $this->notifyBranch(
                $stockTransfer->destination_branch_id,
                'Incoming Stock',
                "Transfer #{$stockTransfer->reference} is on its way from ".$stockTransfer->sourceBranch->name,
                route('stock-transfers.index')
            );

            Log::info('Transfer SENT successfully with delivery info.', [
                'transfer_id' => $stockTransfer->id,
                'delivery_type' => $deliveryType,
                'user_id' => Auth::id(),
            ]);

            return back()->with('flash.success', "Transfer #{$stockTransfer->id} marked as SENT. Stock has been deducted from the source branch.");

        } catch (\Throwable $e) {
            DB::rollBack();
            Log::error('Stock Transfer Send Failed: '.$e->getMessage(), [
                'transfer_id' => $stockTransfer->id,
                'file' => $e->getFile(),
                'line' => $e->getLine(),
            ]);

            return back()->with('flash.error', 'Failed to mark transfer as sent: '.$e->getMessage());
        }
    }

    /**
     * Update an outsourced transfer's carrier cost, payment timing and paid
     * flag while it is on the road or after arrival.
     */
    public function updateDeliveryCost(Request $request, StockTransfer $stockTransfer)
    {
        if ($stockTransfer->delivery_type !== 'external') {
            return back()->with('error', 'Internal dispatch costs are derived from the vehicle fuel log.');
        }

        if (! in_array($stockTransfer->status, ['sent', 'received'])) {
            return back()->with('error', 'Delivery costs can be edited once the transfer is dispatched.');
        }

        $data = $request->validate([
            'delivery_cost' => ['nullable', 'numeric', 'min:0', 'max:9999999999.99'],
            'delivery_cost_paid' => ['nullable', 'boolean'],
            'delivery_payment_timing' => ['nullable', Rule::in(StockTransfer::PAYMENT_TIMINGS)],
        ]);

        $cost = isset($data['delivery_cost']) ? round((float) $data['delivery_cost'], 2) : null;
        $timing = $data['delivery_payment_timing'] ?? null;

        if ($cost !== null && $cost > 0 && empty($timing)) {
            return back()->with('error', 'Choose when the carrier is paid: before departure or on arrival.');
        }

        $stockTransfer->update([
            'delivery_cost' => $cost,
            'delivery_cost_paid' => $cost !== null && $cost > 0 && (bool) ($data['delivery_cost_paid'] ?? false),
            'delivery_payment_timing' => $cost !== null && $cost > 0 ? $timing : null,
        ]);

        ExpenseLedger::syncStockTransfer($stockTransfer);

        return back()->with('success', 'Delivery cost updated.');
    }

    /**
     * API endpoint to change the transfer status to 'received' and commit stock IN to destination.
     */
    final public function receive(StockTransfer $stockTransfer)
    {
        // --- Logging Start ---
        Log::info('--- Stock Transfer RECEIVE Attempt ---', [
            'transfer_id' => $stockTransfer->id,
            'current_status' => $stockTransfer->status,
            'current_approved_status' => $stockTransfer->approved_status,
            'user_id' => Auth::id(),
        ]);

        // --- Pre-checks ---
        if ($stockTransfer->status !== 'sent') {
            Log::warning('Receive Rejected: Status is not SENT.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'Only SENT transfers can be marked as RECEIVED.');
        }

        if ($stockTransfer->approved_status !== 'approved') {
            Log::warning('Receive Rejected: Transfer was not APPROVED.', ['transfer_id' => $stockTransfer->id]);

            return back()->with('flash.error', 'Cannot receive a transfer that was not approved by management.');
        }

        $stockTransfer->load('items.product');
        $user = Auth::user();

        try {
            $stockTransfer->receiveInto($user->id);

            DockBooking::completeForSource('stock_transfer_id', $stockTransfer->id);

            // 🟢 1. NOTIFY DESTINATION (Stock Added)
            $this->notifyBranch(
                $stockTransfer->destination_branch_id,
                'Stock Received',
                "Transfer #{$stockTransfer->reference} items added to inventory.",
                route('stock-transfers.index')
            );

            // 🟢 2. NOTIFY SOURCE (Completion)
            $this->notifyBranch(
                $stockTransfer->source_branch_id,
                'Transfer Completed',
                "Transfer #{$stockTransfer->reference} was received by destination.",
                route('stock-transfers.index')
            );

            Log::info('Transfer RECEIVED successfully. Stock updated at destination.', [
                'transfer_id' => $stockTransfer->id,
                'destination_branch_id' => $stockTransfer->destination_branch_id,
                'user_id' => Auth::id(),
            ]);

            return back()->with('flash.success', "Transfer #{$stockTransfer->id} marked as RECEIVED. Stock has been added to the destination branch.");

        } catch (\Throwable $e) {
            Log::error('Stock Transfer Receive Failed: '.$e->getMessage(), [
                'transfer_id' => $stockTransfer->id,
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'trace' => $e->getTraceAsString(),
            ]);

            return back()->with('flash.error', 'Failed to mark transfer as received: '.$e->getMessage());
        }
    }

    // ... Export methods remain the same ...

    /**
     * Counted products only move in whole quantities; weighed products accept
     * fractions. The message names the product and the unit.
     *
     * @param  array<int, array{product_id: int|string, quantity: int|string}>  $items
     */
    protected function assertQuantities(array $items): void
    {
        $products = Product::with('unit')
            ->whereIn('id', collect($items)->pluck('product_id')->map(fn ($id) => (int) $id)->unique())
            ->get()
            ->keyBy('id');

        foreach (array_values($items) as $index => $item) {
            $product = $products->get((int) $item['product_id']);

            if ($product) {
                Quantity::guardProduct($product, $item['quantity'], "items.{$index}.quantity", $product->name);
            }
        }
    }

    /**
     * Refuse a dispatch line that asks for more units than the source branch
     * has on hand. The ledger still guards the final send, but this keeps the
     * operator honest at the form.
     *
     * @param  array<int, array{product_id: int|string, quantity: int|string}>  $items
     *
     * @throws ValidationException
     */
    protected function assertSourceStock(int $branchId, array $items): void
    {
        $needed = collect($items)
            ->groupBy(fn (array $item) => (int) $item['product_id'])
            ->map(fn ($rows) => Quantity::normalize($rows->sum(fn (array $item) => (float) $item['quantity'])))
            ->filter(fn (float $quantity) => $quantity > 0);

        if ($needed->isEmpty()) {
            return;
        }

        $available = Stock::withoutGlobalScopes()
            ->where('branch_id', $branchId)
            ->whereIn('product_id', $needed->keys())
            ->pluck('current_stock', 'product_id');

        $short = $needed->filter(fn (float $quantity, $productId) => $quantity > Quantity::normalize($available[$productId] ?? 0));

        if ($short->isEmpty()) {
            return;
        }

        $productId = (int) $short->keys()->first();
        $name = Product::query()->whereKey($productId)->value('name') ?? 'that product';
        $onHand = Quantity::normalize($available[$productId] ?? 0);

        throw ValidationException::withMessages([
            'items' => "Only {$onHand} unit(s) of {$name} are on hand at the source branch.",
        ]);
    }

    public function exportSinglePdf(StockTransfer $stockTransfer)
    {
        // Load relationships including Product details for the item list
        $stockTransfer->load(['sourceBranch', 'destinationBranch', 'user', 'items.product']);

        $pdf = Pdf::loadView('stock-transfers.single-pdf', compact('stockTransfer'))
            ->setPaper('a4', 'portrait');

        return $pdf->stream("transfer_note_{$stockTransfer->reference}.pdf");
    }

    /**
     * Single Excel: Detailed Item List
     */
    public function exportSingleExcel(StockTransfer $stockTransfer)
    {
        $stockTransfer->load(['sourceBranch', 'destinationBranch', 'user', 'items.product']);

        return Excel::download(
            new class($stockTransfer) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $transfer;

                public function __construct($transfer)
                {
                    $this->transfer = $transfer;
                }

                public function collection()
                {
                    // Flatten: One row per ITEM, not per transfer
                    $rows = collect([]);
                    foreach ($this->transfer->items as $item) {
                        $rows->push([
                            'Reference' => $this->transfer->reference,
                            'Date' => $this->transfer->transfer_date?->format('Y-m-d'),
                            'Source' => $this->transfer->sourceBranch->name ?? 'N/A',
                            'Destination' => $this->transfer->destinationBranch->name ?? 'N/A',
                            'Status' => Str::upper($this->transfer->status),
                            'Product Name' => $item->product->name ?? 'Unknown',
                            'Product SKU' => $item->product->sku ?? '—',
                            'Quantity' => $item->quantity,
                            'Notes' => $this->transfer->notes,
                            'Initiated By' => $this->transfer->user->name ?? 'N/A',
                        ]);
                    }

                    return $rows;
                }

                public function headings(): array
                {
                    return ['Reference', 'Date', 'Source', 'Destination', 'Status', 'Product Name', 'Product SKU', 'Quantity', 'Notes', 'Initiated By'];
                }
            },
            "transfer_{$stockTransfer->reference}.xlsx"
        );
    }

    /**
     * Bulk PDF: Register Log
     */
    public function bulkExportPDF($ids)
    {
        // $ids is now passed directly from the URL (e.g., "1,2,3")
        $idArray = explode(',', $ids);

        $transfers = StockTransfer::whereIn('id', $idArray) // 🟢 Use $idArray here
            ->with(['sourceBranch', 'destinationBranch', 'user'])
            ->withCount('items')
            ->latest()
            ->get();

        if ($transfers->isEmpty()) {
            return back()->with('flash.error', 'No transfers selected for export.');
        }

        $pdf = Pdf::loadView('stock-transfers.bulk-pdf', compact('transfers'))
            ->setPaper('a4', 'portrait');

        return $pdf->download('stock_transfers_register.pdf');
    }

    /**
     * Bulk Excel: Register Log
     */
    // 🟢 FIX: Remove (Request $request) and replace with ($ids)

    public function bulkExportExcel($ids)
    {
        // $ids is now passed directly from the URL
        $idArray = explode(',', $ids);

        $transfers = StockTransfer::whereIn('id', $idArray) // 🟢 Use $idArray here
            ->with(['sourceBranch', 'destinationBranch', 'user'])
            ->withCount('items')
            ->latest()
            ->get();

        if ($transfers->isEmpty()) {
            return back()->with('flash.error', 'No transfers selected for export.');
        }

        return Excel::download(
            new class($transfers) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $transfers;

                public function __construct($transfers)
                {
                    $this->transfers = $transfers;
                }

                public function collection()
                {
                    return $this->transfers->map(fn ($t) => [
                        'ID' => $t->id,
                        'Reference' => $t->reference ?? 'N/A',
                        'Source' => $t->sourceBranch->name ?? 'N/A',
                        'Destination' => $t->destinationBranch->name ?? 'N/A',
                        'Status' => Str::title($t->status),
                        'Transfer Date' => $t->transfer_date?->format('Y-m-d'),
                        'Items Count' => $t->items_count,
                        'Initiated By' => $t->user->name ?? 'N/A',
                        'Created At' => optional($t->created_at)->format('d M Y'),
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'Reference', 'Source', 'Destination', 'Status', 'Transfer Date', 'Items Count', 'Initiated By', 'Created At'];
                }
            },
            'stock_transfers_register.xlsx'
        );
    }
}
