<?php

namespace App\Http\Controllers;

use App\Mail\PurchaseOrderMail;
use App\Models\AdjustmentReason;
use App\Models\Branch;
use App\Models\CompanySetting;
use App\Models\DockBooking;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\StockLocationAllocation;
use App\Models\Supplier;
use App\Models\SupplierDeliverySchedule;
use App\Models\WarehouseLocation;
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
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class PurchaseOrderController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        // Pack branches keep the purchase-order register on the Warehousing
        // board (Inbound); the standalone list only serves unpacked branches.
        // Approvers keep the register so they can clear the shop approval queue.
        if (WarehouseScope::replacesTransferScreens($request->user())
            && ! $request->user()->can('approve-purchase-orders')) {
            return redirect('/warehousing?tab=inbound');
        }

        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');
        $status = (string) $request->input('status', '');

        $statuses = [
            PurchaseOrder::STATUS_DRAFT,
            PurchaseOrder::STATUS_PENDING_APPROVAL,
            PurchaseOrder::STATUS_ORDERED,
            PurchaseOrder::STATUS_PARTIAL,
            PurchaseOrder::STATUS_RECEIVED,
            PurchaseOrder::STATUS_CANCELLED,
        ];

        if (! in_array($status, $statuses, true)) {
            $status = '';
        }

        $query = PurchaseOrder::with([
            'supplier:id,name,email',
            'branch:id,name,type',
            'user:id,name',
            'items.product',
            'approvedBy:id,name',
            'receivedBy:id,name',
            'emails' => fn ($query) => $query
                ->with('sentBy:id,name')
                ->latest()
                ->limit(10),
        ]);

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('po_number', 'ilike', "%{$search}%")
                    ->orWhere('status', 'ilike', "%{$search}%")
                    ->orWhereHas('supplier', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                    ->orWhereHas('branch', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"))
                    ->orWhereHas('user', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%"));
            });
        }

        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            if ($start && $end) {
                $query->whereBetween('order_date', [$start, $end]);
            } elseif ($start) {
                $query->whereDate('order_date', '>=', $start);
            } elseif ($end) {
                $query->whereDate('order_date', '<=', $end);
            }
        }

        if ($status !== '') {
            $query->where('status', $status);
        }

        $stats = [
            'draft_count' => PurchaseOrder::where('status', 'draft')->count(),
            'pending_approval_count' => PurchaseOrder::where('status', 'pending_approval')->count(),
            'pending_value' => PurchaseOrder::whereIn('status', ['ordered', 'partial'])->sum('total_amount'),
            'received_count' => PurchaseOrder::where('status', 'received')->count(),
        ];

        $suppliers = Supplier::select('id', 'name')->orderBy('name')->get();
        $branches = Branch::query()->canReceiveDeliveries()->where('is_active', true)->select('id', 'name')->orderBy('name')->get();
        $products = Product::select('id', 'name', 'sku', 'buying_price')
            ->where('is_purchasable', true)
            ->orderBy('name')
            ->get();

        $totalCount = PurchaseOrder::count();
        $filteredCount = $query->count();

        $transform = function (PurchaseOrder $po) use ($request) {
            return [
                'id' => $po->id,
                'po_number' => $po->po_number,
                'supplier_name' => $po->supplier->name ?? 'Unknown',
                'branch_name' => $po->branch->name ?? 'N/A',
                'branch_id' => $po->branch_id,
                'status' => $po->status,
                'total_amount' => (float) $po->total_amount,
                'delivery_cost' => $po->delivery_cost === null ? null : (float) $po->delivery_cost,
                'delivery_cost_display' => $po->delivery_cost === null ? null : 'KSh '.number_format((float) $po->delivery_cost, 2),
                'delivery_cost_paid' => (bool) $po->delivery_cost_paid,
                'order_date' => $po->order_date->format('Y-m-d'),
                'expected_date' => $po->expected_delivery_date ? $po->expected_delivery_date->format('Y-m-d') : '-',
                'created_by' => $po->user->name ?? 'System',
                'approved_by' => $po->approvedBy->name ?? null,
                'approval_notes' => $po->approval_notes,
                'notes' => $po->notes,
                'requires_approval' => $po->requiresApproval(),
                'can_approve' => $request->user()->can('approve-purchase-orders'),
                'received_by' => $po->receivedBy->name ?? null,
                'items_count' => $po->items->count(),
                'items' => $po->items->map(fn ($item) => [
                    'id' => $item->id,
                    'product_id' => $item->product_id,
                    'product_name' => $item->product->name ?? 'Deleted',
                    'sku' => $item->product->sku ?? '-',
                    'qty' => $item->quantity_ordered,
                    'quantity_received' => Quantity::normalize($item->quantity_received),
                    'tracks_batch' => (bool) ($item->product->tracks_batch ?? false),
                    'cost' => $item->unit_cost,
                    'total' => $item->total_cost,
                ]),
                'supplier_email' => $po->supplier->email ?? null,
                'emails' => $po->emails->map(fn ($email) => [
                    'id' => $email->id,
                    'sent_to' => $email->sent_to,
                    'sent_by' => $email->sentBy?->name,
                    'status' => $email->status,
                    'error' => $email->error,
                    'sent_at' => optional($email->created_at)->format('d M Y H:i'),
                ])->values(),
            ];
        };

        if ($perPage === -1) {
            $all = $query->latest('created_at')->get()->map($transform);
            $purchaseOrders = [
                'data' => $all, 'total' => $filteredCount, 'per_page' => $perPage, 'from' => 1, 'to' => $all->count(), 'links' => [],
            ];
        } else {
            $paginator = $query->latest('created_at')->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transform);
            $purchaseOrders = $paginator;
        }

        return Inertia::render('purchase-orders/index', [
            'purchaseOrders' => $purchaseOrders,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'status']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'stats' => $stats,
            'canApprove' => $request->user()->can('approve-purchase-orders'),
            'lookupData' => compact('suppliers', 'branches', 'products'),
        ]);
    }

    /**
     * Show the full-page purchase order builder.
     */
    public function create()
    {
        $suppliers = Supplier::select('id', 'name', 'contact_person', 'phone', 'email', 'address')
            ->orderBy('name')
            ->get();
        $branches = Branch::query()->canReceiveDeliveries()->where('is_active', true)->select('id', 'name', 'type')->orderBy('name')->get();
        $products = Product::select('id', 'name', 'sku', 'buying_price')
            ->where('is_purchasable', true)
            ->orderBy('name')
            ->get();

        return Inertia::render('purchase-orders/create', [
            'lookupData' => compact('suppliers', 'branches', 'products'),
            'defaults' => [
                'branch_id' => $branches->firstWhere('id', Auth::user()->branch_id)?->id
                    ?? $branches->first()?->id,
                'order_date' => now()->format('Y-m-d'),
            ],
        ]);
    }

    public function store(Request $request)
    {
        try {
            $validated = $request->validate([
                'supplier_id' => 'required|exists:suppliers,id',
                'branch_id' => [
                    'required',
                    Rule::exists('branches', 'id')->where(
                        fn ($q) => $q->where('receives_supplier_deliveries', true)
                            ->where('is_active', true)
                            ->whereNull('deleted_at')
                    ),
                ],
                'order_date' => 'required|date',
                'expected_delivery_date' => 'nullable|date|after_or_equal:order_date',
                'notes' => 'nullable|string',
                'mark_ordered' => 'nullable|boolean',
                'from_inbound' => 'nullable|boolean',
                'print_after' => 'nullable|boolean',
                'supplier_delivery_schedule_id' => 'nullable|integer|exists:supplier_delivery_schedules,id',
                'items' => 'required|array|min:1',
                'items.*.product_id' => ['required', Rule::exists('products', 'id')->where('is_purchasable', true)],
                'items.*.quantity' => 'required|numeric|min:0.001',
                'items.*.cost' => 'required|numeric|min:0',
            ]);
        } catch (\Illuminate\Validation\ValidationException $e) {
            throw $e;
        }

        $this->assertItemQuantities($validated['items']);

        if (! empty($validated['supplier_delivery_schedule_id'])) {
            $scheduleFits = SupplierDeliverySchedule::query()
                ->whereKey($validated['supplier_delivery_schedule_id'])
                ->where('branch_id', $validated['branch_id'])
                ->where('supplier_id', $validated['supplier_id'])
                ->exists();

            if (! $scheduleFits) {
                throw ValidationException::withMessages([
                    'supplier_delivery_schedule_id' => 'That schedule belongs to a different supplier or branch.',
                ]);
            }
        }

        $fromInbound = $request->boolean('from_inbound');
        // Orders raised from the warehouse board wait for supplier
        // confirmation; the operator confirms them from the Inbound register.
        $markOrdered = ! $fromInbound && $request->boolean('mark_ordered');

        // Shop branches cannot send an order straight to the supplier unless
        // the person raising it carries the approval ability.
        $branch = Branch::findOrFail($validated['branch_id']);
        $requiresApproval = ! $branch->isWarehouse();
        $canApprove = $request->user()->can('approve-purchase-orders');
        $pendingApproval = $markOrdered && $requiresApproval && ! $canApprove;
        $markOrdered = $markOrdered && ! $pendingApproval;

        DB::beginTransaction();
        try {
            $poNumber = PurchaseOrder::nextNumber();

            $grandTotal = 0;
            $itemsToCreate = [];

            foreach ($validated['items'] as $item) {
                $lineTotal = $item['quantity'] * $item['cost'];
                $grandTotal += $lineTotal;

                $itemsToCreate[] = new PurchaseOrderItem([
                    'product_id' => $item['product_id'],
                    'quantity_ordered' => $item['quantity'],
                    'quantity_received' => 0,
                    'unit_cost' => $item['cost'],
                    'total_cost' => $lineTotal,
                ]);
            }

            // 🟢 CRITICAL: Bypassing Global Scope to avoid "Undefined Column" error
            $po = PurchaseOrder::withoutGlobalScope(\App\Models\Scopes\BranchScope::class)->create([
                'po_number' => $poNumber,
                'supplier_id' => $validated['supplier_id'],
                'branch_id' => $validated['branch_id'],
                'supplier_delivery_schedule_id' => $validated['supplier_delivery_schedule_id'] ?? null,
                'user_id' => Auth::id(), // Ensure this exists in migration
                'requested_by_id' => Auth::id(),
                'order_date' => $validated['order_date'],
                'expected_delivery_date' => $validated['expected_delivery_date'] ?? null,
                'total_amount' => $grandTotal,
                'status' => $pendingApproval ? 'pending_approval' : ($markOrdered ? 'ordered' : 'draft'),
                'approved_by_id' => $markOrdered ? Auth::id() : null,
                'approved_at' => $markOrdered ? now() : null,
                'notes' => $validated['notes'] ?? null,
            ]);

            $po->items()->saveMany($itemsToCreate);

            DB::commit();

            try {
                $this->notifyBranch(
                    $po->branch_id,
                    'New PO Request',
                    "PO #{$poNumber} created by ".Auth::user()->name.'. Status: '.($pendingApproval ? 'Awaiting approval.' : ($markOrdered ? 'Ordered.' : 'Awaiting confirmation.')),
                    route('purchase-orders.index')
                );

                if ($pendingApproval) {
                    $this->notifyPermissionHolders(
                        'approve-purchase-orders',
                        'PO awaiting approval',
                        "PO #{$poNumber} for {$branch->name} was raised by ".Auth::user()->name.' and needs your approval.',
                        route('purchase-orders.index', ['status' => 'pending_approval']),
                        $po->branch_id
                    );
                }
            } catch (\Exception $e) {
                // Ignore notification failure
            }

            if ($fromInbound) {
                $redirect = redirect('/warehousing?tab=inbound&branch='.$po->branch_id)
                    ->with('success', "Purchase order {$poNumber} created. Confirm it once the supplier acknowledges.");

                if ($request->boolean('print_after')) {
                    $redirect->with('print_purchase_order', $po->id);
                }

                return $redirect;
            }

            return redirect()->route('purchase-orders.index')->with(
                'flash.success',
                $pendingApproval
                    ? "Purchase Order {$poNumber} sent for approval."
                    : ($markOrdered
                        ? "Purchase Order {$poNumber} created and marked Ordered."
                        : "Purchase Order {$poNumber} created (Draft).")
            );

        } catch (\Exception $e) {
            DB::rollBack();
            report($e);

            return back()->with('flash.error', 'Could not create purchase order: '.$e->getMessage());
        }
    }

    public function update(Request $request, PurchaseOrder $purchaseOrder)
    {
        if ($purchaseOrder->status !== 'draft') {
            return back()->with('flash.error', 'Only draft purchase orders can be edited.');
        }

        $validated = $request->validate([
            'supplier_id' => 'required|exists:suppliers,id',
            'branch_id' => [
                'required',
                Rule::exists('branches', 'id')->where(
                    fn ($q) => $q->where('receives_supplier_deliveries', true)
                        ->where('is_active', true)
                        ->whereNull('deleted_at')
                ),
            ],
            'order_date' => 'required|date',
            'expected_delivery_date' => 'nullable|date',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product_id' => ['required', Rule::exists('products', 'id')->where('is_purchasable', true)],
            'items.*.quantity' => 'required|numeric|min:0.001',
            'items.*.cost' => 'required|numeric|min:0',
        ]);

        $this->assertItemQuantities($validated['items']);

        DB::beginTransaction();
        try {
            $grandTotal = 0;
            $itemsToCreate = [];

            foreach ($validated['items'] as $item) {
                $lineTotal = $item['quantity'] * $item['cost'];
                $grandTotal += $lineTotal;

                $itemsToCreate[] = new PurchaseOrderItem([
                    'product_id' => $item['product_id'],
                    'quantity_ordered' => $item['quantity'],
                    'quantity_received' => 0,
                    'unit_cost' => $item['cost'],
                    'total_cost' => $lineTotal,
                ]);
            }

            $purchaseOrder->update([
                'supplier_id' => $validated['supplier_id'],
                'branch_id' => $validated['branch_id'],
                'order_date' => $validated['order_date'],
                'expected_delivery_date' => $validated['expected_delivery_date'] ?? null,
                'total_amount' => $grandTotal,
                'notes' => $validated['notes'] ?? null,
            ]);

            $purchaseOrder->items()->delete();
            $purchaseOrder->items()->saveMany($itemsToCreate);

            DB::commit();

            return back()->with('flash.success', 'Purchase Order updated successfully.');

        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('flash.error', 'Failed to update PO: '.$e->getMessage());
        }
    }

    public function markOrdered(Request $request, PurchaseOrder $purchaseOrder)
    {
        $user = $request->user();
        $purchaseOrder->loadMissing('branch');

        $approver = $user->can('approve-purchase-orders');

        if ($purchaseOrder->status === PurchaseOrder::STATUS_PENDING_APPROVAL) {
            if (! $approver) {
                return back()->with('flash.error', 'Only an approver can release this purchase order.');
            }

            try {
                $purchaseOrder->update([
                    'status' => PurchaseOrder::STATUS_ORDERED,
                    'approved_by_id' => $user->id,
                    'approved_at' => now(),
                    'approval_notes' => null,
                ]);

                $this->notifyBranch(
                    $purchaseOrder->branch_id,
                    'PO Approved',
                    "PO #{$purchaseOrder->po_number} was approved by {$user->name} and is now Ordered.",
                    route('purchase-orders.index')
                );

                return back()->with('flash.success', "PO {$purchaseOrder->po_number} approved and marked Ordered.");
            } catch (\Exception $e) {
                return back()->with('flash.error', 'Action failed: '.$e->getMessage());
            }
        }

        if ($purchaseOrder->status !== PurchaseOrder::STATUS_DRAFT) {
            return back()->with('flash.error', 'Only drafts can be marked as ordered.');
        }

        // Shop orders with no approver at the keyboard wait for sign-off
        // instead of jumping straight to the supplier.
        if ($purchaseOrder->requiresApproval() && ! $approver) {
            $purchaseOrder->update(['status' => PurchaseOrder::STATUS_PENDING_APPROVAL]);

            try {
                $this->notifyPermissionHolders(
                    'approve-purchase-orders',
                    'PO awaiting approval',
                    "PO #{$purchaseOrder->po_number} for ".($purchaseOrder->branch?->name ?? 'a shop').' was raised by '.$user->name.' and needs your approval.',
                    route('purchase-orders.index', ['status' => 'pending_approval']),
                    $purchaseOrder->branch_id
                );
            } catch (\Exception $e) {
                // Ignore notification failure
            }

            return back()->with('flash.success', "PO {$purchaseOrder->po_number} sent for approval.");
        }

        try {
            $purchaseOrder->update([
                'status' => PurchaseOrder::STATUS_ORDERED,
                'approved_by_id' => $user->id,
                'approved_at' => now(),
                'approval_notes' => null,
            ]);

            $this->notifyBranch(
                $purchaseOrder->branch_id,
                'PO Sent to Supplier',
                "PO #{$purchaseOrder->po_number} is now Ordered.",
                route('purchase-orders.index')
            );

            return back()->with('flash.success', 'PO marked as Ordered.');
        } catch (\Exception $e) {
            return back()->with('flash.error', 'Action failed: '.$e->getMessage());
        }
    }

    /**
     * Return a pending shop order to its author with a reason instead of
     * letting it reach the supplier.
     */
    public function reject(Request $request, PurchaseOrder $purchaseOrder)
    {
        if (! $request->user()->can('approve-purchase-orders')) {
            return back()->with('flash.error', 'You are not allowed to reject purchase orders.');
        }

        if ($purchaseOrder->status !== PurchaseOrder::STATUS_PENDING_APPROVAL) {
            return back()->with('flash.error', 'Only orders awaiting approval can be returned.');
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
        ]);

        $purchaseOrder->update([
            'status' => PurchaseOrder::STATUS_DRAFT,
            'approval_notes' => $validated['reason'],
            'approved_by_id' => null,
            'approved_at' => null,
        ]);

        try {
            $this->notifyBranch(
                $purchaseOrder->branch_id,
                'PO returned',
                "PO #{$purchaseOrder->po_number} was returned by {$request->user()->name}: {$validated['reason']}",
                route('purchase-orders.index')
            );
        } catch (\Exception $e) {
            // Ignore notification failure
        }

        return back()->with('flash.success', "PO {$purchaseOrder->po_number} returned to draft.");
    }

    public function markReceived(Request $request, PurchaseOrder $purchaseOrder)
    {
        if (! in_array($purchaseOrder->status, ['ordered', 'partial'])) {
            return back()->with('flash.error', 'Only ordered POs can be received.');
        }

        $data = $request->validate([
            'delivery_cost' => ['nullable', 'numeric', 'min:0', 'max:9999999999.99'],
            'delivery_cost_paid' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'items' => ['nullable', 'array'],
            'items.*.id' => ['required_with:items', 'integer'],
            'items.*.good' => ['required_with:items', 'numeric', 'min:0'],
            'items.*.damaged' => ['nullable', 'numeric', 'min:0'],
            'items.*.missing' => ['nullable', 'numeric', 'min:0'],
            'items.*.batch_no' => ['nullable', 'string', 'max:100'],
            'items.*.expiry_date' => ['nullable', 'date'],
        ]);

        $advanced = $this->supportsPartialReceipts($purchaseOrder);
        $lines = collect($data['items'] ?? []);
        $reason = AdjustmentReason::firstOrCreate(['name' => 'PO Receive'], ['name' => 'PO Receive', 'type' => 'in']);

        DB::beginTransaction();

        try {
            // Serialise concurrent receive submissions: the second one must see
            // the quantities and status the first one committed.
            $purchaseOrder = PurchaseOrder::whereKey($purchaseOrder->id)->lockForUpdate()->firstOrFail();

            if (! in_array($purchaseOrder->status, ['ordered', 'partial'])) {
                DB::rollBack();

                return back()->with('flash.error', 'This purchase order is no longer open for receiving.');
            }

            $purchaseOrder->load('items.product');

            foreach ($lines as $entry) {
                $receivedItem = $purchaseOrder->items->first(fn ($row) => (int) $row->id === (int) $entry['id']);

                if ($receivedItem?->product) {
                    Quantity::guardProduct($receivedItem->product, $entry['good'] ?? 0, 'items', $receivedItem->product->name);
                    Quantity::guardProduct($receivedItem->product, $entry['damaged'] ?? 0, 'items', $receivedItem->product->name);
                }
            }

            if ($lines->isNotEmpty()) {
                $known = $purchaseOrder->items->pluck('id')->map(fn ($id) => (int) $id);
                $unknown = $lines->pluck('id')->map(fn ($id) => (int) $id)->diff($known);

                if ($unknown->isNotEmpty()) {
                    throw ValidationException::withMessages(['items' => 'A receipt line does not belong to this purchase order.']);
                }
            }

            $receivedNow = [];
            $receiptRows = [];

            foreach ($purchaseOrder->items as $item) {
                $remaining = max(0, Quantity::normalize(Quantity::normalize($item->quantity_ordered) - Quantity::normalize($item->quantity_received)));

                if ($lines->isNotEmpty()) {
                    $line = $lines->first(fn ($entry) => (int) $entry['id'] === (int) $item->id);
                    $good = Quantity::normalize($line['good'] ?? 0);
                    $damaged = Quantity::normalize($line['damaged'] ?? 0);
                    $missing = Quantity::normalize($line['missing'] ?? 0);
                } else {
                    $good = $remaining;
                    $damaged = 0;
                    $missing = 0;
                    $line = null;
                }

                $batchNo = $item->product?->tracks_batch ? ($line['batch_no'] ?? null) : null;
                $expiryDate = $item->product?->tracks_batch ? ($line['expiry_date'] ?? null) : null;

                $accounted = Quantity::normalize($good + $damaged + $missing);

                if ($accounted - $remaining > 0.0005) {
                    throw ValidationException::withMessages([
                        'items' => 'Receipt for '.($item->product?->name ?? 'this line').' exceeds the '.Quantity::format($remaining).' outstanding units.',
                    ]);
                }

                if (! $advanced && $lines->isNotEmpty() && abs($accounted - $remaining) > 0.0005) {
                    throw ValidationException::withMessages([
                        'items' => 'Account for all '.Quantity::format($remaining).' outstanding units of '.($item->product?->name ?? 'this line').' — the rest is short.',
                    ]);
                }

                if ($good > 0) {
                    StockLedger::post(
                        (int) $item->product_id,
                        (int) $purchaseOrder->branch_id,
                        $good,
                        StockLedger::PURCHASE_RECEIPT,
                        $purchaseOrder,
                        $reason->id,
                        "PO Receive #{$purchaseOrder->po_number}",
                        batchNo: $batchNo,
                        expiryDate: $expiryDate,
                    );

                    $receivedNow[] = [
                        'product_id' => (int) $item->product_id,
                        'name' => $item->product?->name ?? 'Unknown product',
                        'quantity' => $good,
                    ];
                }

                if ($good + $damaged > 0) {
                    $item->update(['quantity_received' => Quantity::normalize(Quantity::normalize($item->quantity_received) + $good + $damaged)]);
                }

                if ($good + $damaged + $missing > 0) {
                    $receiptRows[] = [
                        'purchase_order_item_id' => $item->id,
                        'quantity_good' => $good,
                        'quantity_damaged' => $damaged,
                        'quantity_missing' => $missing,
                    ];
                }
            }

            $receipt = $purchaseOrder->receipts()->create([
                'user_id' => Auth::id(),
                'received_at' => now(),
                'delivery_cost' => $data['delivery_cost'] ?? null,
                'delivery_cost_paid' => (bool) ($data['delivery_cost_paid'] ?? false),
                'notes' => $data['notes'] ?? null,
            ]);

            if ($receiptRows !== []) {
                $receipt->items()->createMany($receiptRows);
            }

            $purchaseOrder->refresh();
            $complete = $purchaseOrder->items->every(
                fn (PurchaseOrderItem $item) => Quantity::normalize($item->quantity_received) + 0.0005 >= Quantity::normalize($item->quantity_ordered)
            );
            $status = $advanced && ! $complete ? 'partial' : 'received';

            $purchaseOrder->update([
                'status' => $status,
                'received_by_id' => $status === 'received' ? Auth::id() : $purchaseOrder->received_by_id,
                'received_at' => $status === 'received' ? now() : $purchaseOrder->received_at,
            ]);

            $this->syncReceiptTotals($purchaseOrder);

            if ($status === 'received' && $purchaseOrder->deliverySchedule) {
                $purchaseOrder->deliverySchedule->advancePast(Carbon::today());
            }

            DockBooking::completeForSource('purchase_order_id', $purchaseOrder->id);

            DB::commit();

            $this->notifyBranch(
                $purchaseOrder->branch_id,
                'Stock Received',
                $status === 'received'
                    ? "PO #{$purchaseOrder->po_number} received in full."
                    : "PO #{$purchaseOrder->po_number} part-received — lines still outstanding.",
                route('stocks.index')
            );

            $putaway = $this->putawayPayload($purchaseOrder, $receivedNow);
            $message = $status === 'received'
                ? 'Goods received.'
                : 'Goods received — some units are still outstanding.';

            $response = back()->with('success', $message)->with('flash.success', $message);

            return $putaway ? $response->with('putaway', $putaway) : $response;

        } catch (ValidationException $e) {
            DB::rollBack();

            throw $e;
        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('flash.error', 'Failed to receive goods: '.$e->getMessage());
        }
    }

    /**
     * Advanced packs can leave a delivery open with units outstanding; the
     * operator can later close the remainder as a recorded shortage.
     */
    public function closeShort(PurchaseOrder $purchaseOrder)
    {
        if (! in_array($purchaseOrder->status, ['ordered', 'partial'])) {
            return back()->with('flash.error', 'Only open purchase orders can be closed.');
        }

        if (! $this->supportsPartialReceipts($purchaseOrder)) {
            return back()->with('flash.error', 'Close outstanding units on the standard receive form.');
        }

        DB::beginTransaction();

        try {
            $purchaseOrder = PurchaseOrder::whereKey($purchaseOrder->id)->lockForUpdate()->firstOrFail();

            if (! in_array($purchaseOrder->status, ['ordered', 'partial'])) {
                DB::rollBack();

                return back()->with('flash.error', 'This purchase order is already closed.');
            }

            $purchaseOrder->load('items');

            $rows = [];
            $short = 0;

            foreach ($purchaseOrder->items as $item) {
                $remaining = max(0, Quantity::normalize(Quantity::normalize($item->quantity_ordered) - Quantity::normalize($item->quantity_received)));

                if ($remaining === 0) {
                    continue;
                }

                $short = Quantity::normalize($short + $remaining);
                $rows[] = [
                    'purchase_order_item_id' => $item->id,
                    'quantity_good' => 0,
                    'quantity_damaged' => 0,
                    'quantity_missing' => $remaining,
                ];
            }

            if ($rows === []) {
                DB::rollBack();

                return back()->with('flash.error', 'Nothing is outstanding on this purchase order.');
            }

            $receipt = $purchaseOrder->receipts()->create([
                'user_id' => Auth::id(),
                'received_at' => now(),
                'notes' => 'Delivery closed short — remaining units recorded as missing.',
            ]);

            $receipt->items()->createMany($rows);

            $purchaseOrder->update([
                'status' => 'received',
                'received_by_id' => Auth::id(),
                'received_at' => now(),
            ]);

            $this->syncReceiptTotals($purchaseOrder);

            if ($purchaseOrder->deliverySchedule) {
                $purchaseOrder->deliverySchedule->advancePast(Carbon::today());
            }

            DockBooking::completeForSource('purchase_order_id', $purchaseOrder->id);

            DB::commit();

            $this->notifyBranch(
                $purchaseOrder->branch_id,
                'Delivery Closed Short',
                "PO #{$purchaseOrder->po_number} closed with {$short} unit(s) short.",
                route('purchase-orders.index')
            );

            return back()->with('flash.success', "Delivery closed — {$short} unit(s) recorded short.");
        } catch (\Exception $e) {
            DB::rollBack();

            return back()->with('flash.error', 'Could not close the delivery: '.$e->getMessage());
        }
    }

    /**
     * @param  array<int, array{product_id: int|string, quantity: int|string}>  $items
     */
    protected function assertItemQuantities(array $items): void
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

    protected function supportsPartialReceipts(PurchaseOrder $purchaseOrder): bool
    {
        $branch = Branch::query()->whereKey($purchaseOrder->branch_id)->first();

        return $branch?->warehouse_pack === Branch::WAREHOUSE_PACK_ADVANCED;
    }

    /**
     * Receipts carry the delivery cost; the PO shows the running total and
     * only counts as paid once every charged receipt is paid.
     */
    protected function syncReceiptTotals(PurchaseOrder $purchaseOrder): void
    {
        $sum = $purchaseOrder->receipts()->sum('delivery_cost');
        $hasCost = $purchaseOrder->receipts()->whereNotNull('delivery_cost')->exists();
        $unpaid = $purchaseOrder->receipts()
            ->whereNotNull('delivery_cost')
            ->where('delivery_cost_paid', false)
            ->exists();

        $purchaseOrder->forceFill([
            'delivery_cost' => $hasCost ? $sum : null,
            'delivery_cost_paid' => $hasCost && ! $unpaid,
        ])->save();

        ExpenseLedger::syncPurchaseOrder($purchaseOrder);
    }

    /**
     * Delivery costs are optional on receipt (suppliers do not always charge) and
     * may be confirmed or marked paid after the goods arrive.
     */
    public function updateDeliveryCost(Request $request, PurchaseOrder $purchaseOrder)
    {
        if ($purchaseOrder->status !== 'received') {
            return back()->with('error', 'Delivery costs are recorded on receipt.');
        }

        $data = $request->validate([
            'delivery_cost' => ['nullable', 'numeric', 'min:0', 'max:9999999999.99'],
            'delivery_cost_paid' => ['nullable', 'boolean'],
        ]);

        $purchaseOrder->update([
            'delivery_cost' => $data['delivery_cost'] ?? null,
            'delivery_cost_paid' => (bool) ($data['delivery_cost_paid'] ?? false),
        ]);

        ExpenseLedger::syncPurchaseOrder($purchaseOrder);

        return back()->with('success', 'Delivery cost updated.');
    }

    /**
     * After a receipt, offer bin placement for the goods that just landed.
     * Only branches running the bins feature, with a user holding putaway
     * rights and at least one active bin, get the prompt.
     *
     * @param  array<int, array{product_id: int, name: string, quantity: int}>  $items
     * @return array<string, mixed>|null
     */
    protected function putawayPayload(PurchaseOrder $order, array $items): ?array
    {
        $user = Auth::user();

        if (! $user || $items === [] || ! $user->can('perform-putaway')) {
            return null;
        }

        $branch = Branch::query()->whereKey($order->branch_id)->first();

        if (! $branch
            || $branch->warehouse_pack === Branch::WAREHOUSE_PACK_NONE
            || ! $branch->hasWarehouseFeature('bins')) {
            return null;
        }

        $locations = WarehouseLocation::query()
            ->where('branch_id', $branch->id)
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('code')
            ->get();

        $bins = $locations->where('kind', WarehouseLocation::KIND_BIN);

        if ($bins->isEmpty()) {
            return null;
        }

        $indexed = $locations->keyBy('id');
        $usage = StockLocationAllocation::query()
            ->where('branch_id', $branch->id)
            ->selectRaw('warehouse_location_id, SUM(quantity) AS units')
            ->groupBy('warehouse_location_id')
            ->pluck('units', 'warehouse_location_id');

        $pathFor = function (WarehouseLocation $node) use ($indexed): string {
            $parts = [$node->code];
            $cursor = $node;

            while ($cursor->parent_id && $indexed->has($cursor->parent_id)) {
                $cursor = $indexed->get($cursor->parent_id);
                array_unshift($parts, $cursor->code);
            }

            return implode(' / ', $parts);
        };

        return [
            'branch_id' => $branch->id,
            'branch_name' => $branch->name,
            'source_type' => 'purchase_order',
            'source_id' => $order->id,
            'items' => $items,
            'bins' => $bins->map(function (WarehouseLocation $bin) use ($pathFor, $usage) {
                $used = (int) ($usage[$bin->id] ?? 0);

                return [
                    'id' => $bin->id,
                    'path' => $pathFor($bin),
                    'free' => $bin->capacity === null ? null : max(0, $bin->capacity - $used),
                ];
            })->values(),
        ];
    }

    public function cancel(PurchaseOrder $purchaseOrder)
    {
        if ($purchaseOrder->status === 'received') {
            return back()->with('flash.error', 'Cannot cancel a received order.');
        }

        $purchaseOrder->update([
            'status' => 'cancelled',
            'cancelled_by_id' => Auth::id(),
            'cancelled_at' => now(),
        ]);

        DockBooking::releaseForSource('purchase_order_id', $purchaseOrder->id);

        $this->notifyBranch(
            $purchaseOrder->branch_id,
            'PO Cancelled',
            "PO #{$purchaseOrder->po_number} was cancelled.",
            route('purchase-orders.index')
        );

        return back()->with('flash.success', 'Purchase Order cancelled.');
    }

    public function destroy(PurchaseOrder $purchaseOrder)
    {
        if ($purchaseOrder->status !== 'draft') {
            return back()->with('flash.error', 'Only drafts can be deleted.');
        }

        $purchaseOrder->items()->delete();
        DockBooking::releaseForSource('purchase_order_id', $purchaseOrder->id);
        ExpenseLedger::forget('purchase_order', (int) $purchaseOrder->id);
        $purchaseOrder->delete();

        return back()->with('flash.success', 'Draft PO deleted.');
    }

    public function exportSinglePdf(PurchaseOrder $purchaseOrder)
    {
        $purchaseOrder->load(['supplier', 'branch', 'user', 'items.product', 'approvedBy', 'receivedBy']);
        $company = CompanySetting::where('is_default', true)->first() ?? CompanySetting::first();
        $pdf = Pdf::loadView('purchase-orders.single-pdf', compact('purchaseOrder', 'company'))->setPaper('a4', 'portrait');

        return $pdf->stream("PO_{$purchaseOrder->po_number}.pdf");
    }

    /**
     * Email the purchase order PDF to the supplier. Sends synchronously (this
     * stack runs no queue worker) and records every attempt as evidence.
     */
    public function email(Request $request, PurchaseOrder $purchaseOrder)
    {
        $purchaseOrder->load(['supplier', 'branch', 'user', 'items.product', 'approvedBy', 'receivedBy']);

        $recipient = $purchaseOrder->supplier?->email;

        if (! $recipient) {
            throw ValidationException::withMessages([
                'recipient' => 'This supplier has no email address on file. Add one on the Suppliers screen first.',
            ]);
        }

        if (! in_array($purchaseOrder->status, [PurchaseOrder::STATUS_DRAFT, PurchaseOrder::STATUS_ORDERED], true)) {
            throw ValidationException::withMessages([
                'status' => 'Only draft or ordered purchase orders can be emailed.',
            ]);
        }

        // A shop draft is not allowed to reach the supplier before sign-off.
        if ($purchaseOrder->requiresApproval() && $purchaseOrder->status !== PurchaseOrder::STATUS_ORDERED) {
            throw ValidationException::withMessages([
                'status' => 'This shop purchase order must be approved before it can be emailed to the supplier.',
            ]);
        }

        $request->validate([
            'resend' => ['nullable', 'boolean'],
        ]);

        $previous = $purchaseOrder->emails()
            ->where('status', 'sent')
            ->latest()
            ->first();

        if ($previous && ! $request->boolean('resend')) {
            throw ValidationException::withMessages([
                'resend' => "This purchase order was already emailed to {$previous->sent_to} on {$previous->created_at->format('d M Y H:i')}. Confirm to send it again.",
            ]);
        }

        try {
            Mail::to($recipient)->send(new PurchaseOrderMail($purchaseOrder));
        } catch (\Throwable $exception) {
            Log::error('Purchase order email failed.', [
                'purchase_order_id' => $purchaseOrder->id,
                'recipient' => $recipient,
                'error' => $exception->getMessage(),
            ]);

            $purchaseOrder->emails()->create([
                'sent_to' => $recipient,
                'sent_by_id' => $request->user()->id,
                'status' => 'failed',
                'error' => $exception->getMessage(),
            ]);

            throw ValidationException::withMessages([
                'recipient' => 'Could not email the purchase order ('.$exception->getMessage().'). Check the mail settings and try again.',
            ]);
        }

        $purchaseOrder->emails()->create([
            'sent_to' => $recipient,
            'sent_by_id' => $request->user()->id,
            'status' => 'sent',
        ]);

        return back()->with('flash.success', "Purchase order {$purchaseOrder->po_number} emailed to {$recipient}.");
    }

    public function exportSingleExcel(PurchaseOrder $purchaseOrder)
    {
        $purchaseOrder->load(['items.product']);

        return Excel::download(
            new class($purchaseOrder) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\ShouldAutoSize, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $po;

                public function __construct($po)
                {
                    $this->po = $po;
                }

                public function collection()
                {
                    return $this->po->items->map(fn ($item) => [
                        'PO Number' => $this->po->po_number,
                        'Product' => $item->product->name,
                        'SKU' => $item->product->sku,
                        'Quantity' => $item->quantity_ordered,
                        'Unit Cost' => $item->unit_cost,
                        'Line Total' => $item->total_cost,
                    ]);
                }

                public function headings(): array
                {
                    return ['PO Number', 'Product', 'SKU', 'Quantity', 'Unit Cost', 'Total'];
                }
            },
            "PO_{$purchaseOrder->po_number}.xlsx"
        );
    }

    public function bulkExportPDF($ids)
    {
        $idArray = explode(',', $ids);
        $purchaseOrders = PurchaseOrder::whereIn('id', $idArray)->with(['supplier', 'branch', 'requestedBy'])->latest('order_date')->get();
        if ($purchaseOrders->isEmpty()) {
            return back()->with('flash.error', 'No records selected.');
        }
        $company = CompanySetting::where('is_default', true)->first() ?? CompanySetting::first();
        $pdf = Pdf::loadView('purchase-orders.bulk-pdf', compact('purchaseOrders', 'company'))->setPaper('a4', 'landscape');

        return $pdf->download('Purchase_Orders_Log.pdf');
    }

    public function bulkExportExcel($ids)
    {
        $idArray = explode(',', $ids);
        $purchaseOrders = PurchaseOrder::whereIn('id', $idArray)->with(['supplier', 'branch', 'user'])->latest('order_date')->get();
        if ($purchaseOrders->isEmpty()) {
            return back()->with('flash.error', 'No records selected.');
        }

        return Excel::download(
            new class($purchaseOrders) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $pos;

                public function __construct($pos)
                {
                    $this->pos = $pos;
                }

                public function collection()
                {
                    return $this->pos->map(fn ($po) => [
                        'PO Number' => $po->po_number,
                        'Date' => $po->order_date->format('Y-m-d'),
                        'Supplier' => $po->supplier->name ?? 'N/A',
                        'Branch' => $po->branch->name ?? 'N/A',
                        'Total Amount' => $po->total_amount,
                        'Status' => Str::title($po->status),
                        'Created By' => $po->user->name,
                    ]);
                }

                public function headings(): array
                {
                    return ['PO Number', 'Date', 'Supplier', 'Branch', 'Total Amount', 'Status', 'Created By'];
                }
            },
            'Purchase_Orders_Log.xlsx'
        );
    }
}
