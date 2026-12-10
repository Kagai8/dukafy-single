<?php

namespace App\Http\Controllers;

use App\Models\CompanySetting;
use App\Models\CustomerReturn;
use App\Models\CustomerReturnItem;
use App\Models\Delivery;
use App\Models\DockBooking;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderItem;
use App\Models\Stock;
use App\Models\StockAdjustment;
use App\Models\StockCountLine;
use App\Models\StockCountSession;
use App\Models\StockLocationAllocation;
use App\Models\StockLot;
use App\Models\Supplier;
use App\Models\SupplierDeliverySchedule;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\WarehouseDock;
use App\Models\WarehouseLocation;
use App\Models\WarehouseTask;
use App\Support\Quantity;
use App\Support\StockLedger;
use App\Support\SupplierReturnRegister;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The store's warehousing board.
 *
 * Every tab is gated by the permission map, so any user holding the matching
 * permission gets the tools.
 */
class WarehouseController extends Controller
{
    protected const TABS = [
        ['id' => 'overview', 'label' => 'Overview', 'icon' => 'LayoutGrid'],
        ['id' => 'inbound', 'label' => 'Inbound', 'icon' => 'ArrowDownToLine'],
        ['id' => 'returns', 'label' => 'Supplier returns', 'icon' => 'RotateCcw', 'permission' => 'access-supplier-returns'],
        ['id' => 'docks', 'label' => 'Docks', 'icon' => 'Truck', 'permissions' => ['access-docks', 'book-dock-slots', 'manage-docks']],
        ['id' => 'tasks', 'label' => 'Tasks', 'icon' => 'ListChecks', 'permissions' => ['access-tasks', 'manage-tasks', 'perform-tasks']],
        ['id' => 'stock', 'label' => 'Stock', 'icon' => 'Package'],
        ['id' => 'counts', 'label' => 'Counts', 'icon' => 'ClipboardCheck', 'permission' => 'access-cycle-counts'],
        ['id' => 'history', 'label' => 'History', 'icon' => 'ScrollText'],
        ['id' => 'aging', 'label' => 'Aging', 'icon' => 'CalendarClock'],
        ['id' => 'locations', 'label' => 'Locations', 'icon' => 'MapPin'],
    ];

    /** Inbound is split into its own tab set: PO & Deliveries, Inbound Log. */
    protected const INBOUND_SUBTABS = ['po', 'log'];

    /** Purchase orders keep their whole lifecycle in the registry. */
    protected const INBOUND_STATUSES = ['draft', 'pending_approval', 'ordered', 'partial', 'received', 'cancelled'];

    /** Inbound log groups events by the document family they belong to. */
    protected const INBOUND_LOG_GROUPS = ['orders', 'receipts'];

    /** Counts keep live sheets, then read-only evidence. */
    protected const COUNT_SUBTABS = ['live', 'history'];

    /** Docks keep a live day board and a read-only booking history. */
    protected const DOCK_SUBTABS = ['board', 'history'];

    /** Tasks keep a live board (mine / open) and a read-only closed list. */
    protected const TASK_SUBTABS = ['mine', 'everyone', 'done'];

    public function index(Request $request): Response
    {
        if (! CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING)) {
            abort(403, 'Warehousing is switched off for this business.');
        }

        $tabs = $this->tabsFor($request->user());
        $tab = $this->resolveTab($request, $tabs);

        $today = now()->startOfDay();
        $dateFrom = $this->dateInput($request, 'date_from');
        $dateTo = $this->dateInput($request, 'date_to');

        // The inbound/purchase-order registers open on the current month and
        // widen when the operator picks dates. An explicit empty date param
        // (the Clear link) means "all dates".
        if ($tab === 'inbound' && ! $request->has('date_from') && ! $request->has('date_to')) {
            $dateFrom = now()->startOfMonth()->toDateString();
            $dateTo = now()->endOfMonth()->toDateString();
        }

        $inboundSub = $tab === 'inbound' ? $this->inboundSub($request) : 'po';
        $inboundStatus = $tab === 'inbound' ? $this->inboundStatus($request, $inboundSub) : null;
        $countSub = $tab === 'counts' ? $this->countSub($request) : 'live';
        $dockSub = $tab === 'docks' ? $this->dockSub($request) : 'board';
        $dockDate = $tab === 'docks' ? $this->dockDateInput($request) : now()->toDateString();
        $canViewEveryoneTasks = $request->user()->isGlobal() || $request->user()->can('view-everyones-tasks');
        $taskSub = $tab === 'tasks' ? $this->taskSub($request, $canViewEveryoneTasks) : 'mine';

        $inbound = null;
        $inboundLog = null;
        $inboundLogCounts = null;
        $inboundCounts = null;
        $inboundStats = null;
        $schedules = null;
        $inboundOperator = null;
        $aging = null;
        $buckets = null;
        $locations = null;
        $stocks = null;
        $stockSummary = null;
        $stockHistory = null;
        $counts = null;
        $countScopes = null;
        $countSummary = null;
        $countDetail = null;
        $docks = null;
        $dockBookings = null;
        $dockSummary = null;
        $dockVehicles = null;
        $dockHistory = null;
        $dockAttachOptions = null;
        $tasks = null;
        $taskBoardStats = null;
        $taskDone = null;
        $taskOptions = null;
        $taskAssignees = null;
        $taskTeamLoad = null;
        $supplierReturns = null;
        $overview = null;

        if ($tab === 'overview') {
            $overview = $this->overviewData($today, $tabs);
        }

        if ($tab === 'inbound') {
            if ($inboundSub === 'po') {
                $inbound = $this->inboundRegistryQuery($inboundStatus, $dateFrom, $dateTo)
                    ->paginate(15)
                    ->withQueryString()
                    ->through(fn (PurchaseOrder $order) => $this->inboundRow($order, $today));

                $schedules = $this->scheduleRows($today);
                $inboundOperator = $this->inboundOperatorData($request);
                $inboundCounts = $this->inboundCounts($dateFrom, $dateTo);
                $inboundStats = $this->inboundPoStats($dateFrom, $dateTo, $today);
            } else {
                // Inbound log — a read-only, event-level trail across purchase
                // orders.
                $events = $this->inboundLogEvents($inboundStatus, $dateFrom, $dateTo);
                $inboundLogCounts = $this->inboundLogGroupCounts($events);
                $page = LengthAwarePaginator::resolveCurrentPage();

                $inboundLog = new LengthAwarePaginator(
                    $events->forPage($page, 15)->values()->all(),
                    $events->count(),
                    15,
                    $page,
                    ['path' => $request->url(), 'query' => $request->query()],
                );

                $inbound = new LengthAwarePaginator([], 0, 15, 1, ['path' => $request->url()]);
                $schedules = [];
                $inboundOperator = $this->inboundOperatorData($request);
                $inboundCounts = $this->inboundCounts($dateFrom, $dateTo);
                $inboundStats = $this->inboundPoStats($dateFrom, $dateTo, $today);
            }
        }

        if ($tab === 'aging') {
            [$buckets, $aging] = $this->aging($request);
        }

        if ($tab === 'returns') {
            $supplierReturns = SupplierReturnRegister::payload($request);
        }

        if ($tab === 'locations') {
            $locations = $this->locations();
        }

        if ($tab === 'stock') {
            [$stocks, $stockSummary] = $this->stockBoard($request);
        }

        if ($tab === 'history') {
            $stockHistory = $this->stockHistory($request);
        }

        if ($tab === 'counts') {
            [$counts, $countScopes, $countSummary] = $this->countBoard($countSub);
            $countDetail = $this->countDetail($request);
        }

        if ($tab === 'docks') {
            if ($dockSub === 'history') {
                $dockHistory = $this->dockHistory();
            } else {
                [$docks, $dockBookings, $dockSummary] = $this->dockBoard($dockDate);
                $dockAttachOptions = $this->dockAttachOptions();
            }

            $dockVehicles = Vehicle::query()
                ->visibleTo($request->user())
                ->orderBy('plate_number')
                ->get(['id', 'plate_number', 'type'])
                ->map(fn (Vehicle $vehicle) => [
                    'id' => $vehicle->id,
                    'plate' => $vehicle->plate_number,
                    'type' => Vehicle::labelFor((string) $vehicle->type),
                ])
                ->values();
        }

        if ($tab === 'tasks') {
            if ($taskSub === 'done') {
                $taskDone = $this->taskDone();
            } else {
                $tasks = $this->taskBoard($taskSub, $request->user(), $today);
            }

            $taskBoardStats = $this->taskStats($request->user()->id, $today);
            $taskAssignees = $this->taskAssignees();
            $taskOptions = $this->taskOptions();

            if ($canViewEveryoneTasks) {
                $taskTeamLoad = $this->taskTeamLoad($taskAssignees, $today);
            }
        }

        return Inertia::render('warehousing/index', [
            'tabs' => $tabs,
            'tab' => $tab,
            'stats' => $this->stats($today),
            'attention' => $this->attention($today),
            'overview' => $overview,
            'inbound' => $inbound,
            'inboundCounts' => $inboundCounts,
            'inboundStats' => $inboundStats,
            'logEvents' => $inboundLog,
            'inboundLogCounts' => $inboundLogCounts,
            'schedules' => $schedules,
            'inboundOperator' => $inboundOperator,
            'supplierReturns' => $supplierReturns,
            'aging' => $aging,
            'agingBuckets' => $buckets,
            'locations' => $locations,
            'stocks' => $stocks,
            'stockSummary' => $stockSummary,
            'stockHistory' => $stockHistory,
            'counts' => $counts,
            'countScopes' => $countScopes,
            'countSummary' => $countSummary,
            'countSub' => $countSub,
            'countDetail' => $countDetail,
            'docks' => $docks,
            'dockBookings' => $dockBookings,
            'dockSummary' => $dockSummary,
            'dockDate' => $dockDate,
            'dockVehicles' => $dockVehicles,
            'dockSub' => $dockSub,
            'dockHistory' => $dockHistory,
            'dockAttachOptions' => $dockAttachOptions,
            'tasks' => $tasks,
            'taskDone' => $taskDone,
            'taskStats' => $taskBoardStats,
            'taskSub' => $taskSub,
            'taskAssignees' => $taskAssignees,
            'taskOptions' => $taskOptions,
            'taskTeamLoad' => $taskTeamLoad,
            'stockMovements' => collect(StockLedger::labels())
                ->map(fn (string $label, string $id) => ['id' => $id, 'name' => $label])
                ->values(),
            'can' => [
                'viewPurchaseOrders' => $request->user()->can('access-purchase-orders'),
                'manageLocations' => $request->user()->can('manage-warehouse-locations'),
                'putaway' => $request->user()->can('perform-putaway'),
                'pickPack' => $request->user()->can('perform-pick-pack'),
                'viewCounts' => $request->user()->can('access-cycle-counts'),
                'performCounts' => $request->user()->can('perform-cycle-counts'),
                'postCounts' => $request->user()->can('post-cycle-counts'),
                'manageDocks' => $request->user()->can('manage-docks'),
                'bookDocks' => $request->user()->can('book-dock-slots'),
                'manageTasks' => $request->user()->can('manage-tasks'),
                'performTasks' => $request->user()->can('perform-tasks'),
                'viewEveryoneTasks' => $canViewEveryoneTasks,
            ],
            'canPrintLabels' => true,
            'labelTypes' => [
                'products' => true,
                'locations' => true,
                'docks' => true,
            ],
            'printPurchaseOrder' => $request->session()->get('print_purchase_order'),
            'filters' => [
                'tab' => $tab,
                'sub' => match ($tab) {
                    'counts' => $countSub,
                    'docks' => $dockSub,
                    'tasks' => $taskSub,
                    default => $inboundSub,
                },
                'status' => $inboundStatus,
                'date_from' => $dateFrom,
                'date_to' => $dateTo,
                'dock_date' => $tab === 'docks' ? $dockDate : null,
            ],
        ]);
    }

    public function labels(Request $request)
    {
        $store = CompanySetting::active();

        $type = (string) $request->input('type', 'products');

        if (! in_array($type, ['products', 'locations', 'docks'], true)) {
            $type = 'products';
        }

        $size = (string) $request->input('size', 'small');

        if (! in_array($size, ['small', 'medium', 'large'], true)) {
            $size = 'small';
        }

        if ($type === 'locations') {
            return response()->view('warehousing.labels-locations', [
                'labels' => $this->locationLabels(),
                'size' => $size,
            ]);
        }

        if ($type === 'docks') {
            return response()->view('warehousing.labels-docks', [
                'docks' => WarehouseDock::query()
                    ->where('is_active', true)
                    ->orderBy('sort_order')
                    ->orderBy('name')
                    ->get(['id', 'name', 'capacity']),
                'size' => $size,
            ]);
        }

        $labels = Stock::query()
            ->with('product:id,name,sku,retail_price,barcode')
            ->where('current_stock', '>', 0)
            ->orderByDesc('current_stock')
            ->limit(200)
            ->get()
            ->filter(fn ($stock) => $stock->product !== null)
            ->map(fn ($stock) => [
                'name' => $stock->product->name,
                'sku' => $stock->product->sku,
                'barcode' => $stock->product->barcode,
                'price' => (float) $stock->product->retail_price,
            ])
            ->values();

        return response()->view('warehousing.labels', [
            'labels' => $labels,
            'size' => $size,
        ]);
    }

    /**
     * Every active zone, rack and bin as a one-line strip label, keyed by the
     * same path the Locations tab shows.
     *
     * @return array<int, array<string, mixed>>
     */
    protected function locationLabels(): array
    {
        $all = WarehouseLocation::query()
            ->get(['id', 'parent_id', 'kind', 'code', 'name', 'capacity', 'is_active']);

        $byId = $all->keyBy('id');

        $pathFor = function (WarehouseLocation $location) use ($byId): array {
            $parts = [$location->code];
            $parentId = $location->parent_id;
            $depth = 0;

            while ($parentId && $depth++ < 10) {
                $parent = $byId->get($parentId);

                if (! $parent) {
                    break;
                }

                array_unshift($parts, $parent->code);
                $parentId = $parent->parent_id;
            }

            return $parts;
        };

        return $all
            ->where('is_active', true)
            ->map(function (WarehouseLocation $location) use ($pathFor) {
                $parts = $pathFor($location);

                return [
                    'kind' => ucfirst($location->kind),
                    'level' => $location->kind,
                    'code' => $location->code,
                    'name' => $location->name,
                    'path' => implode(' / ', array_slice($parts, 0, -1)),
                    'capacity' => $location->kind === WarehouseLocation::KIND_BIN ? $location->capacity : null,
                ];
            })
            ->sortBy('path')
            ->values()
            ->all();
    }

    /**
     * @return array<int, array{id: string, label: string, icon: string, enabled: bool}>
     */
    protected function tabsFor(?User $user = null): array
    {
        return array_map(function (array $tab) use ($user) {
            return [
                'id' => $tab['id'],
                'label' => $tab['label'],
                'icon' => $tab['icon'],
                'enabled' => $this->tabAllowed($tab, $user),
            ];
        }, self::TABS);
    }

    /**
     * A tab with a single `permission` needs it; a tab with a `permissions`
     * list is open to anyone holding at least one of them.
     *
     * @param  array<string, mixed>  $tab
     */
    protected function tabAllowed(array $tab, ?User $user): bool
    {
        if (! isset($tab['permission']) && ! isset($tab['permissions'])) {
            return true;
        }

        if ($user === null) {
            return false;
        }

        return isset($tab['permission'])
            ? $user->can($tab['permission'])
            : $user->canAny($tab['permissions']);
    }

    /**
     * @param  array<int, array{id: string, label: string, icon: string, enabled: bool}>  $tabs
     */
    protected function resolveTab(Request $request, array $tabs): string
    {
        $requested = (string) $request->input('tab', 'overview');

        foreach ($tabs as $tab) {
            if ($tab['id'] === $requested) {
                return $tab['enabled'] ? $tab['id'] : 'overview';
            }
        }

        return 'overview';
    }

    protected function inboundSub(Request $request): string
    {
        $sub = (string) $request->input('sub', 'po');

        return in_array($sub, self::INBOUND_SUBTABS, true) ? $sub : 'po';
    }

    protected function inboundStatus(Request $request, string $sub = 'po'): ?string
    {
        $status = (string) $request->input('status', '');

        $allowed = match ($sub) {
            'log' => self::INBOUND_LOG_GROUPS,
            default => self::INBOUND_STATUSES,
        };

        return in_array($status, $allowed, true) ? $status : null;
    }

    protected function countSub(Request $request): string
    {
        $sub = (string) $request->input('sub', 'live');

        return in_array($sub, self::COUNT_SUBTABS, true) ? $sub : 'live';
    }

    protected function dockSub(Request $request): string
    {
        $sub = (string) $request->input('sub', 'board');

        return in_array($sub, self::DOCK_SUBTABS, true) ? $sub : 'board';
    }

    protected function taskSub(Request $request, bool $canViewEveryone = false): string
    {
        $sub = (string) $request->input('sub', 'mine');

        if (! in_array($sub, self::TASK_SUBTABS, true)) {
            return 'mine';
        }

        return $sub === 'everyone' && ! $canViewEveryone ? 'mine' : $sub;
    }

    /**
     * Day the Docks tab is showing; anything unparseable falls back to today.
     */
    protected function dockDateInput(Request $request): string
    {
        $date = (string) $request->input('dock_date', '');

        if ($date !== '' && strtotime($date) !== false) {
            return Carbon::parse($date)->toDateString();
        }

        return now()->toDateString();
    }

    /**
     * The PO & Deliveries register: every purchase order in the window,
     * whatever its state, newest expected date first.
     */
    protected function inboundRegistryQuery(
        ?string $status = null,
        ?string $dateFrom = null,
        ?string $dateTo = null,
    ) {
        return PurchaseOrder::query()
            ->with([
                'supplier:id,name,phone,email',
                'deliverySchedule:id,cadence_type,interval_days,weekday,next_expected_date',
                'items.product:id,name,sku',
                'receipts.user:id,name',
                'receipts.items',
                'emails' => fn ($query) => $query
                    ->with('sentBy:id,name')
                    ->latest()
                    ->limit(10),
            ])
            ->when($status, fn ($query) => $query->where('status', $status))
            ->when($dateFrom, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date >= ?',
                [$dateFrom]
            ))
            ->when($dateTo, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date <= ?',
                [$dateTo]
            ))
            ->orderByRaw('COALESCE(expected_delivery_date, order_date) desc')
            ->orderByDesc('id');
    }

    /**
     * @return array{all: int, awaiting: int, confirmed: int, partial: int, received: int, cancelled: int}
     */
    protected function inboundCounts(?string $dateFrom, ?string $dateTo): array
    {
        $rows = PurchaseOrder::query()
            ->when($dateFrom, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date >= ?',
                [$dateFrom]
            ))
            ->when($dateTo, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date <= ?',
                [$dateTo]
            ))
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $counts = [
            'awaiting' => (int) ($rows['draft'] ?? 0),
            'confirmed' => (int) ($rows['ordered'] ?? 0),
            'partial' => (int) ($rows['partial'] ?? 0),
            'received' => (int) ($rows['received'] ?? 0),
            'cancelled' => (int) ($rows['cancelled'] ?? 0),
        ];

        return ['all' => array_sum($counts)] + $counts;
    }

    /**
     * @return array{awaiting: int, confirmed: int, overdue: int, partial: int, received: int, value: float}
     */
    protected function inboundPoStats(?string $dateFrom, ?string $dateTo, $today): array
    {
        $counts = $this->inboundCounts($dateFrom, $dateTo);

        $overdue = PurchaseOrder::query()
            ->whereIn('status', ['ordered', 'partial'])
            ->whereNotNull('expected_delivery_date')
            ->whereDate('expected_delivery_date', '<', $today)
            ->when($dateFrom, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date >= ?',
                [$dateFrom]
            ))
            ->when($dateTo, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date <= ?',
                [$dateTo]
            ))
            ->count();

        $value = PurchaseOrder::query()
            ->whereIn('status', ['draft', 'ordered', 'partial'])
            ->when($dateFrom, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date >= ?',
                [$dateFrom]
            ))
            ->when($dateTo, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date <= ?',
                [$dateTo]
            ))
            ->sum('total_amount');

        return [
            'awaiting' => $counts['awaiting'],
            'confirmed' => $counts['confirmed'],
            'overdue' => $overdue,
            'partial' => $counts['partial'],
            'received' => $counts['received'],
            'value' => round((float) $value, 2),
        ];
    }

    /**
     * Every inbound event in the window: purchase order
     * generated/confirmed/cancelled and each receipt (including short-closes).
     * Read-only — nothing here mutates.
     *
     * @return Collection<int, array<string, mixed>>
     */
    protected function inboundLogEvents(?string $group, ?string $dateFrom, ?string $dateTo): Collection
    {
        $from = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
        $to = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

        $events = collect();

        $orders = PurchaseOrder::query()
            ->with([
                'supplier:id,name',
                'requestedBy:id,name',
                'approvedBy:id,name',
                'cancelledBy:id,name',
                'items',
                'receipts.user:id,name',
                'receipts.items',
                'emails' => fn ($query) => $query
                    ->with('sentBy:id,name')
                    ->orderBy('id'),
            ])
            ->get();

        foreach ($orders as $order) {
            $units = Quantity::normalize($order->items->sum('quantity_ordered'));

            $base = [
                'document' => $order->po_number,
                'document_type' => 'po',
                'document_id' => $order->id,
                'party' => $order->supplier?->name ?? 'Supplier',
                'status' => $order->status,
                'expected' => optional($order->expected_delivery_date)->toDateString(),
                'notes' => $order->notes,
                'amount' => null,
                'units' => $units,
                'damaged' => 0,
                'missing' => 0,
                'actor' => null,
                'date_only' => false,
            ];

            if ($order->requested_at ?? $order->created_at) {
                $events->push(array_merge($base, [
                    'id' => 'po-'.$order->id.'-created',
                    'kind' => 'po_created',
                    'group' => 'orders',
                    'actor' => $order->requestedBy?->name,
                    'amount' => (float) $order->total_amount,
                    '_at' => ($order->requested_at ?? $order->created_at)->copy(),
                ]));
            }

            if ($order->approved_at) {
                $events->push(array_merge($base, [
                    'id' => 'po-'.$order->id.'-confirmed',
                    'kind' => 'po_confirmed',
                    'group' => 'orders',
                    'actor' => $order->approvedBy?->name,
                    'amount' => (float) $order->total_amount,
                    '_at' => $order->approved_at->copy(),
                ]));
            }

            if ($order->cancelled_at) {
                $events->push(array_merge($base, [
                    'id' => 'po-'.$order->id.'-cancelled',
                    'kind' => 'po_cancelled',
                    'group' => 'orders',
                    'actor' => $order->cancelledBy?->name,
                    'amount' => (float) $order->total_amount,
                    '_at' => $order->cancelled_at->copy(),
                ]));
            }

            foreach ($order->receipts as $receipt) {
                $damaged = Quantity::normalize($receipt->items->sum('quantity_damaged'));
                $missing = Quantity::normalize($receipt->items->sum('quantity_missing'));
                $good = Quantity::normalize($receipt->items->sum('quantity_good'));
                $short = Str::startsWith((string) $receipt->notes, 'Delivery closed short');

                $events->push(array_merge($base, [
                    'id' => 'po-'.$order->id.'-receipt-'.$receipt->id,
                    'kind' => $short ? 'po_short' : 'po_received',
                    'group' => 'receipts',
                    'actor' => $receipt->user?->name,
                    'units' => $good + $damaged,
                    'damaged' => $damaged,
                    'missing' => $missing,
                    'amount' => $receipt->delivery_cost === null ? null : (float) $receipt->delivery_cost,
                    'notes' => $receipt->notes,
                    '_at' => $receipt->received_at->copy(),
                ]));
            }

            foreach ($order->emails as $email) {
                $failed = $email->status === 'failed';

                $events->push(array_merge($base, [
                    'id' => 'po-'.$order->id.'-email-'.$email->id,
                    'kind' => $failed ? 'po_email_failed' : 'po_emailed',
                    'group' => 'orders',
                    'status' => $email->status,
                    'actor' => $email->sentBy?->name,
                    'notes' => $failed
                        ? 'To '.$email->sent_to.': '.$email->error
                        : 'To '.$email->sent_to,
                    '_at' => $email->created_at->copy(),
                ]));
            }
        }

        return $events
            ->filter(fn (array $event) => $group === null || $event['group'] === $group)
            ->filter(function (array $event) use ($from, $to) {
                $at = $event['_at'];

                return (! $from || $at->gte($from)) && (! $to || $at->lte($to));
            })
            ->sortByDesc(fn (array $event) => $event['_at']->getTimestamp())
            ->values()
            ->map(function (array $event) {
                $at = $event['_at'];
                unset($event['_at']);
                $event['at'] = $at->toDateTimeString();
                $event['date'] = $at->toDateString();

                return $event;
            });
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $events
     * @return array{all: int, orders: int, receipts: int}
     */
    protected function inboundLogGroupCounts(Collection $events): array
    {
        $counts = ['orders' => 0, 'receipts' => 0];

        foreach ($events as $event) {
            $counts[$event['group']]++;
        }

        return ['all' => $events->count()] + $counts;
    }

    protected function deliveryQuery(?string $dateFrom = null, ?string $dateTo = null)
    {
        return PurchaseOrder::query()
            ->with([
                'supplier:id,name,phone',
                'deliverySchedule:id,cadence_type,interval_days,weekday,next_expected_date',
                'items.product:id,name,sku',
                'receipts.user:id,name',
                'receipts.items',
            ])
            ->whereIn('status', ['ordered', 'partial'])
            ->when($dateFrom, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date >= ?',
                [$dateFrom]
            ))
            ->when($dateTo, fn ($query) => $query->whereRaw(
                'COALESCE(expected_delivery_date, order_date)::date <= ?',
                [$dateTo]
            ))
            ->orderByRaw('COALESCE(expected_delivery_date, order_date) asc')
            ->orderBy('id');
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function scheduleRows($today): Collection
    {
        return SupplierDeliverySchedule::query()
            ->with([
                'supplier:id,name,phone',
                'items.product:id,name,sku',
                'purchaseOrders' => fn ($query) => $query
                    ->whereIn('status', ['draft', 'ordered', 'partial'])
                    ->orderByDesc('id'),
            ])
            ->orderBy('next_expected_date')
            ->orderBy('id')
            ->get()
            ->map(function (SupplierDeliverySchedule $schedule) use ($today) {
                $next = $schedule->next_expected_date;
                $overdue = $next->lt($today);
                $open = $schedule->purchaseOrders->first();

                return [
                    'id' => $schedule->id,
                    'supplier_id' => $schedule->supplier_id,
                    'supplier' => $schedule->supplier?->name ?? 'Supplier',
                    'supplier_phone' => $schedule->supplier?->phone,
                    'cadence_type' => $schedule->cadence_type,
                    'interval_days' => $schedule->interval_days,
                    'weekday' => $schedule->weekday,
                    'cadence_label' => $schedule->cadenceLabel(),
                    'next_expected' => $next->toDateString(),
                    'overdue' => $overdue,
                    'days_late' => $overdue ? (int) $next->startOfDay()->diffInDays($today) : 0,
                    'due_in' => $overdue ? 0 : (int) $today->copy()->startOfDay()->diffInDays($next, false),
                    'is_active' => (bool) $schedule->is_active,
                    'notes' => $schedule->notes,
                    'items_count' => $schedule->items->count(),
                    'items' => $schedule->items->map(fn ($item) => [
                        'product_id' => $item->product_id,
                        'product' => $item->product?->name ?? 'Product',
                        'sku' => $item->product?->sku,
                        'quantity' => Quantity::normalize($item->quantity),
                        'unit_cost' => $item->unit_cost === null ? null : (float) $item->unit_cost,
                    ])->values(),
                    'open_po' => $open ? [
                        'id' => $open->id,
                        'number' => $open->po_number,
                        'status' => $open->status,
                    ] : null,
                ];
            })
            ->values();
    }

    /**
     * @return array<string, mixed>
     */
    protected function inboundOperatorData(Request $request): array
    {
        $user = $request->user();

        $suppliers = Supplier::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'phone']);

        $products = Product::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'sku', 'buying_price']);

        $onHand = Stock::query()
            ->pluck('current_stock', 'product_id');

        $lastCosts = PurchaseOrderItem::query()
            ->join('purchase_orders', 'purchase_orders.id', '=', 'purchase_order_items.purchase_order_id')
            ->whereNotNull('purchase_order_items.unit_cost')
            ->orderByDesc('purchase_orders.id')
            ->orderByDesc('purchase_order_items.id')
            ->get(['purchase_order_items.product_id', 'purchase_order_items.unit_cost'])
            ->unique('product_id')
            ->pluck('unit_cost', 'product_id');

        return [
            'receivesDeliveries' => true,
            'suppliers' => $suppliers->map(fn (Supplier $supplier) => [
                'id' => $supplier->id,
                'name' => $supplier->name,
                'phone' => $supplier->phone,
            ])->values(),
            'products' => $products->map(function (Product $product) use ($onHand, $lastCosts) {
                $cost = $lastCosts->get($product->id);

                return [
                    'id' => $product->id,
                    'name' => $product->name,
                    'sku' => $product->sku,
                    'on_hand' => (int) $onHand->get($product->id, 0),
                    'cost' => $cost !== null
                        ? (float) $cost
                        : ($product->buying_price === null ? null : (float) $product->buying_price),
                ];
            })->values(),
            'can' => [
                'create' => $user->can('access-purchase-orders'),
                'confirm' => $user->can('access-purchase-orders'),
                'receive' => $user->can('receive-purchase-order') || $user->can('access-purchase-orders'),
                'cancel' => $user->can('access-purchase-orders'),
                'manageSchedules' => $user->can('manage-delivery-schedules'),
                'generate' => $user->can('manage-delivery-schedules') && $user->can('access-purchase-orders'),
                'print' => $user->can('access-purchase-orders'),
                'email' => $user->can('edit-purchase-order'),
            ],
        ];
    }

    /**
     * @return array{due: int, overdue: int, stock_value: float, stock_lines: int, spend_30d: float, spend_unpaid: float}
     */
    protected function stats($today): array
    {
        $deliveries = $this->deliveryQuery();

        $due = (clone $deliveries)->count();
        $overdue = (clone $deliveries)
            ->whereNotNull('expected_delivery_date')
            ->whereDate('expected_delivery_date', '<', $today)
            ->count();

        $stock = Stock::query()
            ->where('current_stock', '>', 0)
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->selectRaw('COUNT(*) AS lines, COALESCE(SUM(stocks.current_stock * products.retail_price), 0) AS value')
            ->first();

        $cutoff = now()->subDays(30)->startOfDay();

        $poCosts = PurchaseOrder::query()
            ->where('status', 'received')
            ->where('received_at', '>=', $cutoff)
            ->whereNotNull('delivery_cost');

        $spend = round((float) (clone $poCosts)->sum('delivery_cost'), 2);
        $unpaid = round((float) (clone $poCosts)->where('delivery_cost_paid', false)->sum('delivery_cost'), 2);

        return [
            'due' => $due,
            'overdue' => $overdue,
            'stock_value' => round((float) ($stock->value ?? 0), 2),
            'stock_lines' => (int) ($stock->lines ?? 0),
            'spend_30d' => $spend,
            'spend_unpaid' => $unpaid,
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    protected function attention($today): array
    {
        $items = [];

        $orders = $this->deliveryQuery()
            ->whereNotNull('expected_delivery_date')
            ->whereDate('expected_delivery_date', '<', $today)
            ->limit(5)
            ->get();

        foreach ($orders as $order) {
            $items[] = [
                'type' => 'delivery',
                'title' => $order->po_number,
                'subtitle' => $order->supplier?->name ?? 'Supplier',
                'date' => optional($order->expected_delivery_date)->toDateString(),
                'days' => (int) $order->expected_delivery_date->startOfDay()->diffInDays($today),
                'href' => '/purchase-orders',
            ];
        }

        $placed = StockLocationAllocation::query()
            ->selectRaw('product_id, SUM(quantity) AS units')
            ->groupBy('product_id')
            ->pluck('units', 'product_id');

        $lines = Stock::query()
            ->where('current_stock', '>', 0)
            ->get(['product_id', 'current_stock'])
            ->map(fn ($stock) => max(0, Quantity::normalize((float) $stock->current_stock - Quantity::normalize($placed[$stock->product_id] ?? 0))))
            ->filter(fn ($units) => $units > 0);

        if ($lines->isNotEmpty()) {
            $oldest = StockLot::query()
                ->where('quantity_remaining', '>', 0)
                ->min('received_at');

            $items[] = [
                'type' => 'unplaced',
                'title' => $lines->sum().' units not in a bin',
                'subtitle' => $lines->count().' product'.($lines->count() === 1 ? '' : 's').' awaiting putaway',
                'date' => null,
                'days' => self::agingDays($oldest),
                'href' => '/warehousing?tab=locations',
            ];
        }

        return $items;
    }

    /**
     * Everything the Overview tab summarises. Each block reads the same
     * records its detail screen writes, so the summary can never disagree
     * with the tab it points at.
     *
     * @param  array<int, array<string, mixed>>  $tabs
     * @return array<string, mixed>
     */
    protected function overviewData(Carbon $today, array $tabs): array
    {
        return [
            'flow' => $this->overviewFlow(),
            'categories' => $this->overviewCategoryValue(),
            'spend' => $this->overviewSpend(),
            'upcoming' => $this->overviewUpcoming($today),
            'today' => $this->overviewToday($tabs),
            'recent' => $this->overviewRecent(),
        ];
    }

    /**
     * Units in and out per day for the last 14 days, read from the stock
     * ledger's before/after pair so bin relocations net to zero.
     *
     * @return array<int, array<string, mixed>>
     */
    protected function overviewFlow(): array
    {
        $start = now()->subDays(13)->startOfDay();

        $sums = StockAdjustment::query()
            ->where('created_at', '>=', $start)
            ->get(['old_stock', 'new_stock', 'created_at'])
            ->groupBy(fn (StockAdjustment $entry) => $entry->created_at?->toDateString() ?? '')
            ->map(function ($entries) {
                $in = 0;
                $out = 0;

                foreach ($entries as $entry) {
                    $delta = Quantity::normalize((float) $entry->new_stock - (float) $entry->old_stock);

                    if ($delta >= 0) {
                        $in += $delta;
                    } else {
                        $out += abs($delta);
                    }
                }

                return ['inbound' => $in, 'outbound' => $out];
            });

        $days = [];

        for ($offset = 13; $offset >= 0; $offset--) {
            $date = now()->subDays($offset)->startOfDay();
            $day = $sums->get($date->toDateString(), ['inbound' => 0, 'outbound' => 0]);

            $days[] = [
                'date' => $date->toDateString(),
                'label' => $date->format('j M'),
                'short' => $date->format('j'),
                'inbound' => (int) $day['inbound'],
                'outbound' => (int) $day['outbound'],
            ];
        }

        return $days;
    }

    /**
     * Stock value split by product category, largest first.
     *
     * @return array<int, array<string, mixed>>
     */
    protected function overviewCategoryValue(): array
    {
        return Stock::query()
            ->where('stocks.current_stock', '>', 0)
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->leftJoin('categories', 'categories.id', '=', 'products.category_id')
            ->groupByRaw("COALESCE(categories.name, 'Uncategorised')")
            ->selectRaw("COALESCE(categories.name, 'Uncategorised') AS name")
            ->selectRaw('SUM(stocks.current_stock * products.retail_price) AS value')
            ->orderByDesc('value')
            ->limit(5)
            ->get()
            ->map(fn ($row) => [
                'name' => (string) $row->name,
                'value' => round((float) $row->value, 2),
            ])
            ->values()
            ->all();
    }

    /**
     * Delivery spend per day for the last 30 days from the purchase-order
     * delivery costs.
     *
     * @return array{series: array<int, array<string, mixed>>, total: float}
     */
    protected function overviewSpend(): array
    {
        $start = now()->subDays(29)->startOfDay();

        $poByDay = PurchaseOrder::query()
            ->where('status', 'received')
            ->where('received_at', '>=', $start)
            ->whereNotNull('delivery_cost')
            ->get(['received_at', 'delivery_cost'])
            ->filter(fn (PurchaseOrder $order) => $order->received_at !== null)
            ->groupBy(fn (PurchaseOrder $order) => $order->received_at->toDateString())
            ->map(fn ($rows) => (float) $rows->sum('delivery_cost'));

        $series = [];
        $total = 0.0;

        for ($offset = 29; $offset >= 0; $offset--) {
            $date = now()->subDays($offset)->startOfDay();
            $value = round((float) $poByDay->get($date->toDateString(), 0), 2);

            $total += $value;

            $series[] = [
                'date' => $date->toDateString(),
                'label' => $date->format('j M'),
                'value' => $value,
            ];
        }

        return ['series' => $series, 'total' => round($total, 2)];
    }

    /**
     * Deliveries expected over the next week, draft and ordered alike.
     *
     * @return array<int, array<string, mixed>>
     */
    protected function overviewUpcoming(Carbon $today): array
    {
        return PurchaseOrder::query()
            ->whereIn('status', ['draft', 'ordered', 'partial'])
            ->whereNotNull('expected_delivery_date')
            ->whereBetween('expected_delivery_date', [
                $today->toDateString(),
                $today->copy()->addDays(7)->toDateString(),
            ])
            ->with('supplier:id,name')
            ->orderBy('expected_delivery_date')
            ->orderBy('id')
            ->limit(6)
            ->get()
            ->map(fn (PurchaseOrder $order) => [
                'date' => $order->expected_delivery_date->toDateString(),
                'number' => $order->po_number,
                'supplier' => $order->supplier?->name ?? 'Supplier',
                'status' => $order->status,
            ])
            ->values()
            ->all();
    }

    /**
     * Today's control room for docks, bins and tasks.
     *
     * @param  array<int, array<string, mixed>>  $tabs
     * @return array<string, mixed>|null
     */
    protected function overviewToday(array $tabs): ?array
    {
        $dockEnabled = (bool) (collect($tabs)->firstWhere('id', 'docks')['enabled'] ?? false);
        $taskEnabled = (bool) (collect($tabs)->firstWhere('id', 'tasks')['enabled'] ?? false);

        $docks = [];

        if ($dockEnabled) {
            $docks = DockBooking::query()
                ->whereBetween('starts_at', [now()->startOfDay(), now()->endOfDay()])
                ->where('status', '!=', DockBooking::STATUS_CANCELLED)
                ->with($this->dockBookingRelations())
                ->orderBy('starts_at')
                ->limit(5)
                ->get()
                ->map(fn (DockBooking $booking) => [
                    'time' => $booking->starts_at?->format('H:i'),
                    'dock' => $booking->dock?->name ?? 'Dock',
                    'party' => $this->dockPartyLabel($booking),
                    'direction' => $booking->direction,
                    'status' => $booking->status,
                ])
                ->values()
                ->all();
        }

        $tasks = $taskEnabled
            ? WarehouseTask::query()
                ->whereIn('status', WarehouseTask::LIVE_STATUSES)
                ->count()
            : 0;

        $allocated = StockLocationAllocation::query()
            ->selectRaw('product_id, SUM(quantity) AS qty')
            ->groupBy('product_id')
            ->pluck('qty', 'product_id');

        $putaway = Stock::query()
            ->where('current_stock', '>', 0)
            ->get(['product_id', 'current_stock'])
            ->filter(fn (Stock $stock) => (float) ($allocated[$stock->product_id] ?? 0) < (float) $stock->current_stock)
            ->count();

        return [
            'docks' => $docks,
            'tasks' => $tasks,
            'putaway' => $putaway,
        ];
    }

    /**
     * The last few ledger movements, newest first.
     *
     * @return array<int, array<string, mixed>>
     */
    protected function overviewRecent(): array
    {
        return StockAdjustment::query()
            ->whereColumn('old_stock', '!=', 'new_stock')
            ->with('product:id,name')
            ->latest('id')
            ->limit(5)
            ->get()
            ->map(function (StockAdjustment $entry) {
                $change = Quantity::normalize((float) $entry->new_stock - (float) $entry->old_stock);

                return [
                    'at' => $entry->created_at?->format('H:i'),
                    'text' => StockLedger::label($entry->movement_type),
                    'product' => $entry->product?->name ?? 'Stock',
                    'change' => $change,
                    'tone' => $change >= 0 ? 'in' : 'out',
                ];
            })
            ->values()
            ->all();
    }

    /**
     * One line naming the document a dock booking was made for.
     */
    protected function dockPartyLabel(DockBooking $booking): string
    {
        if ($booking->purchaseOrder) {
            return trim($booking->purchaseOrder->po_number.' · '.($booking->purchaseOrder->supplier?->name ?? 'Supplier'), ' ·');
        }

        if ($booking->schedule) {
            return $booking->schedule->supplier?->name ?? 'Scheduled delivery';
        }

        return $booking->vehicle?->plate_number ?? 'Unassigned';
    }

    /**
     * The live stock rows, with binned vs unassigned placement and the
     * board-level totals used by the Stock tab.
     *
     * @return array{0: LengthAwarePaginator, 1: array<string, int|float>}
     */
    protected function stockBoard(Request $request): array
    {
        $search = trim((string) $request->input('search', ''));
        $filter = (string) $request->input('stock_filter', 'all');

        $binned = StockLocationAllocation::query()
            ->join('warehouse_locations', 'warehouse_locations.id', '=', 'stock_location_allocations.warehouse_location_id')
            ->groupBy('stock_location_allocations.product_id')
            ->selectRaw('stock_location_allocations.product_id, SUM(stock_location_allocations.quantity) AS qty')
            ->pluck('qty', 'product_id');

        $stocks = Stock::query()
            ->with(['product:id,name,sku,retail_price'])
            ->when($search !== '', fn ($query) => $query->whereHas('product', fn ($product) => $product
                ->where(fn ($text) => $text
                    ->where('name', 'ilike', "%{$search}%")
                    ->orWhere('sku', 'ilike', "%{$search}%")
                    ->orWhere('barcode', 'ilike', "%{$search}%"))))
            ->when($filter === 'low', fn ($query) => $query->whereColumn('current_stock', '<=', 'reorder_level'))
            ->when($filter === 'out', fn ($query) => $query->where('current_stock', '<=', 0))
            ->orderByDesc('current_stock')
            ->orderBy('id')
            ->paginate(20)
            ->withQueryString()
            ->through(function (Stock $stock) use ($binned) {
                $onHand = Quantity::normalize($stock->current_stock);
                $placed = Quantity::normalize($binned[$stock->product_id] ?? 0);
                $price = (float) ($stock->product?->retail_price ?? 0);

                return [
                    'id' => $stock->id,
                    'product_id' => $stock->product_id,
                    'product' => $stock->product?->name ?? 'Product',
                    'sku' => $stock->product?->sku,
                    'on_hand' => $onHand,
                    'binned' => $placed,
                    'unassigned' => max(0, $onHand - $placed),
                    'reorder_level' => Quantity::normalize($stock->reorder_level),
                    'reorder_quantity' => Quantity::normalize($stock->reorder_quantity),
                    'low' => $onHand <= Quantity::normalize($stock->reorder_level),
                    'out' => $onHand <= 0,
                    'value' => round($onHand * $price, 2),
                    'last_movement' => optional($stock->updated_at)->toDateString(),
                ];
            });

        $totals = Stock::query()
            ->join('products', 'products.id', '=', 'stocks.product_id')
            ->selectRaw('COUNT(*) AS lines, COALESCE(SUM(stocks.current_stock), 0) AS units, COALESCE(SUM(stocks.current_stock * products.retail_price), 0) AS value')
            ->first();

        $units = Quantity::normalize($totals->units ?? 0);
        $binnedUnits = Quantity::normalize($binned->sum());

        $summary = [
            'lines' => (int) ($totals->lines ?? 0),
            'units' => $units,
            'binned' => $binnedUnits,
            'unassigned' => max(0, Quantity::normalize($units - $binnedUnits)),
            'value' => round((float) ($totals->value ?? 0), 2),
        ];

        return [$stocks, $summary];
    }

    /**
     * Accept only plain Y-m-d dates so a malformed filter is ignored rather
     * than blowing up the query.
     */
    protected function dateInput(Request $request, string $key): ?string
    {
        $value = (string) $request->input($key, '');

        return preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) ? $value : null;
    }

    /**
     * The stock ledger: every movement that touched stocks.current_stock,
     * plus in-store bin placements (relocations keep old and new stock equal).
     *
     * @return LengthAwarePaginator
     */
    protected function stockHistory(Request $request)
    {
        $search = trim((string) $request->input('search', ''));
        $movement = (string) $request->input('movement', '');
        $labels = StockLedger::labels();
        $datePattern = '/^\d{4}-\d{2}-\d{2}$/';
        $dateFrom = (string) $request->input('date_from', '');
        $dateTo = (string) $request->input('date_to', '');
        $dateFrom = preg_match($datePattern, $dateFrom) ? $dateFrom : null;
        $dateTo = preg_match($datePattern, $dateTo) ? $dateTo : null;

        return StockAdjustment::query()
            ->with([
                'product:id,name,sku',
                'user:id,name',
                'adjustmentReason:id,name',
            ])
            ->when($search !== '', fn ($query) => $query->whereHas('product', fn ($product) => $product
                ->where(fn ($text) => $text
                    ->where('name', 'ilike', "%{$search}%")
                    ->orWhere('sku', 'ilike', "%{$search}%")
                    ->orWhere('barcode', 'ilike', "%{$search}%"))))
            ->when(array_key_exists($movement, $labels), fn ($query) => $query->where('movement_type', $movement))
            ->when($dateFrom, fn ($query) => $query->whereDate('created_at', '>=', $dateFrom))
            ->when($dateTo, fn ($query) => $query->whereDate('created_at', '<=', $dateTo))
            ->orderByDesc('id')
            ->paginate(25)
            ->withQueryString()
            ->through(function (StockAdjustment $entry) {
                return [
                    'id' => $entry->id,
                    'at' => optional($entry->created_at)->format('d M Y H:i'),
                    'date' => optional($entry->created_at)->toDateString(),
                    'product' => $entry->product?->name ?? 'Product',
                    'sku' => $entry->product?->sku,
                    'movement' => $entry->movement_type,
                    'movement_label' => StockLedger::label($entry->movement_type),
                    'change' => Quantity::normalize((float) $entry->new_stock - (float) $entry->old_stock),
                    'old_stock' => Quantity::normalize($entry->old_stock),
                    'new_stock' => Quantity::normalize($entry->new_stock),
                    'reason' => $entry->adjustmentReason?->name,
                    'source' => $entry->source_type ? class_basename($entry->source_type) : null,
                    'source_id' => $entry->source_id,
                    'notes' => $entry->notes,
                    'by' => $entry->user?->name ?? 'System',
                ];
            });
    }

    protected function aging(Request $request): array
    {
        $lots = StockLot::query()
            ->join('products', 'products.id', '=', 'stock_lots.product_id')
            ->where('stock_lots.quantity_remaining', '>', 0)
            ->select(
                'stock_lots.product_id',
                'stock_lots.quantity_remaining',
                'stock_lots.received_at',
                'products.name',
                'products.sku',
                'products.retail_price',
            )
            ->get();

        $rows = $lots
            ->groupBy(fn ($lot) => $lot->product_id.'|'.self::agingBucket(self::agingDays($lot->received_at)))
            ->map(function ($group) {
                $first = $group->first();
                $days = self::agingDays($group->min('received_at'));

                return [
                    'product_id' => $first->product_id,
                    'name' => $first->name,
                    'sku' => $first->sku,
                    'quantity' => Quantity::normalize($group->sum('quantity_remaining')),
                    'value' => round($group->sum(fn ($lot) => (float) $lot->quantity_remaining * (float) $lot->retail_price), 2),
                    'age_days' => $days,
                    'bucket' => self::agingBucket($days),
                    'received' => Carbon::parse($group->min('received_at'))->toDateString(),
                    'lots' => $group->count(),
                ];
            })
            ->values();

        $buckets = [];

        foreach (['0-30', '31-60', '61-90', '90+'] as $bucket) {
            $group = $rows->where('bucket', $bucket);
            $buckets[$bucket] = [
                'bucket' => $bucket,
                'lines' => $group->count(),
                'quantity' => Quantity::normalize($group->sum('quantity')),
                'value' => round((float) $group->sum('value'), 2),
            ];
        }

        $rows = $rows->sortByDesc('age_days')->values();

        $page = max(1, (int) $request->input('page', 1));
        $perPage = 15;

        $aging = new LengthAwarePaginator(
            $rows->forPage($page, $perPage)->values(),
            $rows->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()],
        );

        return [$buckets, $aging];
    }

    protected static function agingDays(?string $receivedAt): int
    {
        if ($receivedAt === null) {
            return 0;
        }

        return max(0, (int) Carbon::parse($receivedAt)->startOfDay()->diffInDays(now()->startOfDay()));
    }

    protected static function agingBucket(int $days): string
    {
        return match (true) {
            $days <= 30 => '0-30',
            $days <= 60 => '31-60',
            $days <= 90 => '61-90',
            default => '90+',
        };
    }

    /**
     * The zone → rack → bin map: each bin's used units, every
     * stock line's unassigned remainder and the flat bin list for putaway.
     *
     * @return array<string, mixed>
     */
    protected function locations(): array
    {
        $nodes = WarehouseLocation::query()
            ->orderBy('sort_order')
            ->orderBy('code')
            ->get();

        $usage = StockLocationAllocation::query()
            ->selectRaw('warehouse_location_id, SUM(quantity) AS units, COUNT(*) AS lines')
            ->groupBy('warehouse_location_id')
            ->get()
            ->keyBy('warehouse_location_id');

        $indexed = $nodes->keyBy('id');
        $byParent = $nodes->groupBy(fn (WarehouseLocation $node) => $node->parent_id ?? 0);

        $allocationRows = StockLocationAllocation::query()
            ->with('product:id,name,sku')
            ->orderBy('id')
            ->get()
            ->groupBy('warehouse_location_id');

        $pathFor = function (WarehouseLocation $node) use ($indexed): string {
            $parts = [$node->code];
            $cursor = $node;

            while ($cursor->parent_id && $indexed->has($cursor->parent_id)) {
                $cursor = $indexed->get($cursor->parent_id);
                array_unshift($parts, $cursor->code);
            }

            return implode(' / ', $parts);
        };

        $quarantineUnits = CustomerReturnItem::query()
            ->join('customer_returns', 'customer_returns.id', '=', 'customer_return_items.customer_return_id')
            ->where('customer_returns.status', CustomerReturn::STATUS_ACTIVE)
            ->where('customer_return_items.disposition', CustomerReturn::DISPOSITION_DAMAGED)
            ->whereNotNull('customer_return_items.warehouse_location_id')
            ->selectRaw('customer_return_items.warehouse_location_id, SUM(customer_return_items.quantity) AS units')
            ->groupBy('customer_return_items.warehouse_location_id')
            ->pluck('units', 'warehouse_location_id');

        $binRow = function (WarehouseLocation $bin) use ($usage, $allocationRows, $quarantineUnits): array {
            $stat = $usage->get($bin->id);
            $used = (int) ($stat->units ?? 0);
            $capacity = $bin->capacity;

            return [
                'id' => $bin->id,
                'code' => $bin->code,
                'name' => $bin->name,
                'capacity' => $capacity,
                'used' => $used,
                'lines' => (int) ($stat->lines ?? 0),
                'free' => $capacity === null ? null : max(0, $capacity - $used),
                'percent' => $capacity ? min(100, (int) round($used / $capacity * 100)) : null,
                'is_active' => $bin->is_active,
                'is_quarantine' => (bool) $bin->is_quarantine,
                'quarantine_units' => (int) ($quarantineUnits->get($bin->id) ?? 0),
                'parent_id' => $bin->parent_id,
                'allocations' => $allocationRows->get($bin->id, collect())
                    ->map(fn (StockLocationAllocation $allocation) => [
                        'id' => $allocation->id,
                        'product_id' => $allocation->product_id,
                        'name' => $allocation->product?->name ?? 'Unknown product',
                        'sku' => $allocation->product?->sku,
                        'quantity' => Quantity::normalize($allocation->quantity),
                    ])
                    ->values(),
            ];
        };

        $binsFor = function (int $parentId) use ($byParent, $binRow) {
            return $byParent->get($parentId, collect())
                ->where('kind', WarehouseLocation::KIND_BIN)
                ->map($binRow)
                ->values();
        };

        $zones = $nodes
            ->where('kind', WarehouseLocation::KIND_ZONE)
            ->map(function (WarehouseLocation $zone) use ($byParent, $binsFor) {
                $floorBins = $binsFor($zone->id);

                $racks = $byParent->get($zone->id, collect())
                    ->where('kind', WarehouseLocation::KIND_RACK)
                    ->map(function (WarehouseLocation $rack) use ($binsFor) {
                        $bins = $binsFor($rack->id);

                        return [
                            'id' => $rack->id,
                            'code' => $rack->code,
                            'name' => $rack->name,
                            'is_active' => $rack->is_active,
                            'bins' => $bins,
                            'bins_count' => $bins->count(),
                            'used' => Quantity::normalize($bins->sum('used')),
                        ];
                    })
                    ->values();

                $allBins = $floorBins->concat($racks->flatMap(fn (array $rack) => $rack['bins']));
                $capacity = $allBins->whereNotNull('capacity')->sum('capacity');

                return [
                    'id' => $zone->id,
                    'code' => $zone->code,
                    'name' => $zone->name,
                    'is_active' => $zone->is_active,
                    'bins' => $floorBins,
                    'racks' => $racks,
                    'bins_count' => $allBins->count(),
                    'used' => Quantity::normalize($allBins->sum('used')),
                    'capacity' => $capacity > 0 ? (int) $capacity : null,
                ];
            })
            ->values();

        $binOptions = $nodes
            ->where('kind', WarehouseLocation::KIND_BIN)
            ->where('is_active', true)
            ->map(fn (WarehouseLocation $bin) => array_merge($binRow($bin), ['path' => $pathFor($bin)]))
            ->values();

        // Legacy bins saved without a parent never appear under a zone; surface
        // them so they can be given a position instead of silently vanishing.
        $orphanBins = $nodes
            ->where('kind', WarehouseLocation::KIND_BIN)
            ->filter(fn (WarehouseLocation $bin) => $bin->parent_id === null || ! $indexed->has($bin->parent_id))
            ->map($binRow)
            ->values();

        $placedByProduct = StockLocationAllocation::query()
            ->selectRaw('product_id, SUM(quantity) AS units')
            ->groupBy('product_id')
            ->get()
            ->keyBy('product_id');

        $oldestLotByProduct = StockLot::query()
            ->where('quantity_remaining', '>', 0)
            ->selectRaw('product_id, MIN(received_at) AS oldest_received_at')
            ->groupBy('product_id')
            ->pluck('oldest_received_at', 'product_id');

        $stockLines = Stock::query()
            ->with('product:id,name,sku,retail_price')
            ->where('current_stock', '>', 0)
            ->orderByDesc('current_stock')
            ->limit(300)
            ->get()
            ->map(function ($stock) use ($placedByProduct, $oldestLotByProduct) {
                $onHand = Quantity::normalize($stock->current_stock);
                $placed = Quantity::normalize($placedByProduct->get($stock->product_id)->units ?? 0);
                $unassigned = max(0, $onHand - $placed);
                $oldest = $oldestLotByProduct->get($stock->product_id);
                $price = (float) ($stock->product?->retail_price ?? 0);

                return [
                    'product_id' => $stock->product_id,
                    'name' => $stock->product?->name ?? 'Unknown product',
                    'sku' => $stock->product?->sku,
                    'on_hand' => $onHand,
                    'placed' => min($placed, $onHand),
                    'unassigned' => $unassigned,
                    'unassigned_value' => round($unassigned * $price, 2),
                    'age_days' => $unassigned > 0 ? self::agingDays($oldest) : 0,
                    'received' => $oldest ? Carbon::parse($oldest)->toDateString() : null,
                ];
            })
            ->sortByDesc('unassigned')
            ->values();

        return [
            'zones' => $zones,
            'bins' => $binOptions,
            'orphan_bins' => $orphanBins,
            'products' => $stockLines,
            'summary' => [
                'zones' => $zones->count(),
                'bins' => $binOptions->count(),
                'unassigned_lines' => $stockLines->where('unassigned', '>', 0)->count(),
                'unassigned_units' => Quantity::normalize($stockLines->sum('unassigned')),
                'unassigned_value' => round((float) $stockLines->sum('unassigned_value'), 2),
                'quarantine_units' => Quantity::normalize($quarantineUnits->sum()),
            ],
        ];
    }

    /**
     * Counts tab: the live sheet list or its read-only history, plus the
     * scopes a new sheet can cover.
     *
     * @return array{0: array<int, array<string, mixed>>, 1: array<string, mixed>, 2: array<string, mixed>}
     */
    protected function countBoard(string $sub = 'live'): array
    {
        $sessions = StockCountSession::query()
            ->when(
                $sub === 'history',
                fn ($query) => $query
                    ->whereIn('status', [
                        StockCountSession::STATUS_POSTED,
                        StockCountSession::STATUS_CANCELLED,
                    ])
                    ->orderByRaw('COALESCE(posted_at, created_at) DESC')
                    ->orderByDesc('id'),
                fn ($query) => $query
                    ->where('status', StockCountSession::STATUS_OPEN)
                    ->orderByDesc('created_at'),
            )
            ->with(['location', 'createdBy:id,name', 'postedBy:id,name'])
            ->withCount([
                'lines',
                'lines as counted_lines' => fn ($query) => $query->whereNotNull('counted_qty'),
            ])
            ->limit(25)
            ->get();

        $rows = $sessions
            ->map(fn (StockCountSession $session) => [
                'id' => $session->id,
                'reference' => $session->reference,
                'scope' => $session->scope,
                'scope_label' => match ($session->scope) {
                    StockCountSession::SCOPE_ZONE => 'Zone '.($session->location?->path() ?? '—'),
                    StockCountSession::SCOPE_BIN => 'Bin '.($session->location?->path() ?? '—'),
                    default => 'Whole store',
                },
                'status' => $session->status,
                'lines' => (int) $session->lines_count,
                'counted' => (int) $session->counted_lines,
                'created_at' => $session->created_at?->toDateTimeString(),
                'created_by' => $session->createdBy?->name,
                'posted_at' => $session->posted_at?->toDateTimeString(),
                'posted_by' => $session->postedBy?->name,
            ])
            ->values();

        $nodes = WarehouseLocation::query()
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('code')
            ->get();

        $indexed = $nodes->keyBy('id');
        $pathFor = function (WarehouseLocation $node) use ($indexed): string {
            $parts = [$node->code];
            $cursor = $node;

            while ($cursor->parent_id && $indexed->has($cursor->parent_id)) {
                $cursor = $indexed->get($cursor->parent_id);
                array_unshift($parts, $cursor->code);
            }

            return implode(' / ', $parts);
        };

        $scopes = [
            'zones' => $nodes
                ->where('kind', WarehouseLocation::KIND_ZONE)
                ->map(fn (WarehouseLocation $zone) => [
                    'id' => $zone->id,
                    'path' => $pathFor($zone),
                    'name' => $zone->name,
                ])
                ->values(),
            'bins' => $nodes
                ->where('kind', WarehouseLocation::KIND_BIN)
                ->map(fn (WarehouseLocation $bin) => [
                    'id' => $bin->id,
                    'path' => $pathFor($bin),
                    'name' => $bin->name,
                ])
                ->values(),
        ];

        // The summary describes the store, not the visible sub-tab: open
        // work matters while browsing history too.
        $openSessions = StockCountSession::query()
            ->where('status', StockCountSession::STATUS_OPEN)
            ->withCount([
                'lines',
                'lines as counted_lines' => fn ($query) => $query->whereNotNull('counted_qty'),
            ])
            ->get();

        $summary = [
            'open' => $openSessions->count(),
            'awaiting' => (int) $openSessions->sum(fn (StockCountSession $session) => max(
                0,
                (int) $session->lines_count - (int) $session->counted_lines,
            )),
            'closed' => StockCountSession::query()
                ->whereIn('status', [
                    StockCountSession::STATUS_POSTED,
                    StockCountSession::STATUS_CANCELLED,
                ])
                ->count(),
            'last_posted' => StockCountSession::query()
                ->where('status', StockCountSession::STATUS_POSTED)
                ->max('posted_at'),
        ];

        return [$rows, $scopes, $summary];
    }

    /**
     * The Docks tab for one day: the bay registry with that day's load on each
     * bay, and every booking on the day in start order.
     *
     * @return array{0: Collection, 1: Collection, 2: array<string, int>}
     */
    protected function dockBoard(string $date): array
    {
        $start = Carbon::parse($date)->startOfDay();
        $end = (clone $start)->endOfDay();

        $docks = WarehouseDock::query()
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        $bookings = DockBooking::query()
            ->whereBetween('starts_at', [$start, $end])
            ->with($this->dockBookingRelations())
            ->orderBy('starts_at')
            ->orderBy('id')
            ->get();

        $liveBookings = $bookings->where('status', '!=', DockBooking::STATUS_CANCELLED);

        $dockRows = $docks->map(function (WarehouseDock $dock) use ($liveBookings) {
            $dockBookings = $liveBookings->where('warehouse_dock_id', $dock->id);
            $next = $dockBookings
                ->whereIn('status', [DockBooking::STATUS_BOOKED, DockBooking::STATUS_CHECKED_IN])
                ->sortBy('starts_at')
                ->first();

            return [
                'id' => $dock->id,
                'name' => $dock->name,
                'capacity' => $dock->capacity,
                'is_active' => $dock->is_active,
                'notes' => $dock->notes,
                'bookings' => $dockBookings->count(),
                'next' => $next?->starts_at?->format('H:i'),
            ];
        })->values();

        $bookingRows = $bookings->map(fn (DockBooking $booking) => $this->dockBookingRow($booking))->values();

        $summary = [
            'docks' => $docks->where('is_active', true)->count(),
            'bookings' => $liveBookings->count(),
            'on_site' => $liveBookings->where('status', DockBooking::STATUS_CHECKED_IN)->count(),
            'completed' => $liveBookings->where('status', DockBooking::STATUS_COMPLETED)->count(),
        ];

        return [$dockRows, $bookingRows, $summary];
    }

    /** @return array<int, string> */
    protected function dockBookingRelations(): array
    {
        return [
            'dock:id,name',
            'vehicle:id,plate_number,type',
            'createdBy:id,name',
            'schedule:id,supplier_id,next_expected_date',
            'schedule.supplier:id,name',
            'purchaseOrder:id,po_number,supplier_id,expected_delivery_date',
            'purchaseOrder.supplier:id,name',
        ];
    }

    /** @return array<string, mixed> */
    protected function dockBookingRow(DockBooking $booking): array
    {
        return [
            'id' => $booking->id,
            'dock_id' => $booking->warehouse_dock_id,
            'dock_name' => $booking->dock?->name ?? 'Dock',
            'direction' => $booking->direction,
            'status' => $booking->status,
            'date' => $booking->starts_at?->toDateString(),
            'starts' => $booking->starts_at?->format('H:i'),
            'ends' => $booking->ends_at?->format('H:i'),
            'vehicle' => $booking->vehicle?->plate_number,
            'vehicle_type' => $booking->vehicle ? Vehicle::labelFor((string) $booking->vehicle->type) : null,
            'source' => $this->dockSourceLabel($booking),
            'notes' => $booking->notes,
            'created_by' => $booking->createdBy?->name,
        ];
    }

    /**
     * The document a booking was made for, as a one-line chip label.
     */
    protected function dockSourceLabel(DockBooking $booking): ?string
    {
        if ($booking->schedule) {
            $supplier = $booking->schedule->supplier?->name ?? 'Supplier';
            $due = $booking->schedule->next_expected_date?->format('j M');

            return "Delivery · {$supplier}".($due ? " · due {$due}" : '');
        }

        if ($booking->purchaseOrder) {
            $supplier = $booking->purchaseOrder->supplier?->name;
            $due = $booking->purchaseOrder->expected_delivery_date?->format('j M');

            return trim(
                $booking->purchaseOrder->po_number
                .($supplier ? " · {$supplier}" : '')
                .($due ? " · due {$due}" : '')
            );
        }

        return null;
    }

    /**
     * Closed bookings across every day, newest close first — the Docks tab's
     * read-only evidence view.
     *
     * @return array<string, mixed>
     */
    protected function dockHistory(): array
    {
        $base = DockBooking::query()
            ->whereIn('status', DockBooking::CLOSED_STATUSES);

        $counts = [
            'all' => (clone $base)->count(),
            'completed' => (clone $base)->where('status', DockBooking::STATUS_COMPLETED)->count(),
            'cancelled' => (clone $base)->where('status', DockBooking::STATUS_CANCELLED)->count(),
        ];

        $rows = $base
            ->with($this->dockBookingRelations())
            ->orderByRaw('COALESCE(completed_at, updated_at, starts_at) DESC')
            ->orderByDesc('id')
            ->limit(25)
            ->get()
            ->map(fn (DockBooking $booking) => [
                ...$this->dockBookingRow($booking),
                'closed_at' => ($booking->completed_at ?? $booking->updated_at)?->format('j M · H:i'),
            ])
            ->values();

        return ['rows' => $rows, 'counts' => $counts];
    }

    /**
     * Work a booking can attach to: inbound supplier deliveries and purchase
     * orders. Capped so the picker stays light.
     *
     * @return array<string, Collection>
     */
    protected function dockAttachOptions(): array
    {
        $schedules = SupplierDeliverySchedule::query()
            ->where('is_active', true)
            ->with('supplier:id,name')
            ->orderBy('next_expected_date')
            ->limit(20)
            ->get()
            ->map(fn (SupplierDeliverySchedule $schedule) => [
                'value' => "schedule:{$schedule->id}",
                'label' => 'Delivery · '.($schedule->supplier?->name ?? 'Supplier')
                    .($schedule->next_expected_date ? ' · due '.$schedule->next_expected_date->format('j M') : ''),
                'direction' => DockBooking::DIRECTION_INBOUND,
            ]);

        $orders = PurchaseOrder::query()
            ->whereIn('status', [
                PurchaseOrder::STATUS_DRAFT,
                PurchaseOrder::STATUS_ORDERED,
                PurchaseOrder::STATUS_PARTIAL,
            ])
            ->with('supplier:id,name')
            ->orderByRaw('COALESCE(expected_delivery_date, order_date) ASC')
            ->limit(20)
            ->get()
            ->map(fn (PurchaseOrder $order) => [
                'value' => "purchase_order:{$order->id}",
                'label' => $order->po_number
                    .($order->supplier ? ' · '.$order->supplier->name : '')
                    .($order->expected_delivery_date ? ' · due '.$order->expected_delivery_date->format('j M') : ''),
                'direction' => DockBooking::DIRECTION_INBOUND,
            ]);

        return [
            'deliveries' => $schedules->concat($orders)->values(),
            'loads' => collect(),
        ];
    }

    /**
     * Live tasks for the board: the user's own queue, or everyone's work for
     * people allowed to see it,
     * most urgent first (overdue, then urgent, then nearest due).
     *
     * @return Collection<int, array<string, mixed>>
     */
    protected function taskBoard(string $sub, User $user, $today): Collection
    {
        $query = WarehouseTask::query()
            ->whereIn('status', WarehouseTask::LIVE_STATUSES)
            ->with($this->taskRelations());

        if ($sub === 'mine') {
            $query->where('assigned_to_id', $user->id);
        }

        return $query
            ->orderByRaw('CASE WHEN due_at < ? THEN 0 ELSE 1 END', [$today->toDateString()])
            ->orderByRaw('CASE WHEN priority = ? THEN 0 ELSE 1 END', [WarehouseTask::PRIORITY_URGENT])
            ->orderByRaw('due_at ASC NULLS LAST')
            ->orderByDesc('id')
            ->limit(100)
            ->get()
            ->map(fn (WarehouseTask $task) => $this->taskRow($task, $user, $today))
            ->values();
    }

    /**
     * @return array{mine: int, overdue: int, unassigned: int, done_week: int}
     */
    protected function taskStats(int $userId, $today): array
    {
        $live = WarehouseTask::query()
            ->whereIn('status', WarehouseTask::LIVE_STATUSES);

        return [
            'mine' => (clone $live)->where('assigned_to_id', $userId)->count(),
            'live' => (clone $live)->count(),
            'overdue' => (clone $live)->whereNotNull('due_at')->whereDate('due_at', '<', $today)->count(),
            'unassigned' => (clone $live)->whereNull('assigned_to_id')->count(),
            'done_week' => WarehouseTask::query()
                ->where('status', WarehouseTask::STATUS_DONE)
                ->where('completed_at', '>=', now()->subDays(7))
                ->count(),
        ];
    }

    /**
     * Closed tasks, newest close first — the Tasks tab's read-only evidence.
     *
     * @return array<string, mixed>
     */
    protected function taskDone(): array
    {
        $base = WarehouseTask::query()
            ->whereIn('status', WarehouseTask::CLOSED_STATUSES);

        $counts = [
            'all' => (clone $base)->count(),
            'done' => (clone $base)->where('status', WarehouseTask::STATUS_DONE)->count(),
            'cancelled' => (clone $base)->where('status', WarehouseTask::STATUS_CANCELLED)->count(),
        ];

        $user = request()->user();
        $today = now()->startOfDay();

        $rows = $base
            ->with($this->taskRelations())
            ->orderByRaw('COALESCE(completed_at, updated_at) DESC')
            ->orderByDesc('id')
            ->limit(25)
            ->get()
            ->map(fn (WarehouseTask $task) => $this->taskRow($task, $user, $today, closed: true))
            ->values();

        return ['rows' => $rows, 'counts' => $counts];
    }

    /** @return array<int, string> */
    protected function taskRelations(): array
    {
        return [
            'assignedTo:id,name',
            'createdBy:id,name',
            'completedBy:id,name',
            'source',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    protected function taskRow(WarehouseTask $task, User $user, $today, bool $closed = false): array
    {
        $live = ! $closed && in_array($task->status, WarehouseTask::LIVE_STATUSES, true);

        return [
            'id' => $task->id,
            'type' => $task->type,
            'type_label' => WarehouseTask::TYPE_LABELS[$task->type] ?? ucfirst((string) $task->type),
            'title' => $task->title,
            'instructions' => $task->instructions,
            'status' => $task->status,
            'priority' => $task->priority,
            'assigned_to_id' => $task->assigned_to_id,
            'assignee' => $task->assignedTo?->name,
            'due_at' => $task->due_at?->toDateString(),
            'due_label' => $task->due_at?->format('j M'),
            'is_overdue' => $live && $task->due_at !== null && $task->due_at->lt($today),
            'started' => $task->started_at !== null,
            'created_by' => $task->createdBy?->name,
            'created_at' => $task->created_at?->format('j M'),
            'completed_by' => $task->completedBy?->name,
            'closed_at' => ($task->completed_at ?? $task->updated_at)?->format('j M · H:i'),
            'linked' => $this->taskLinked($task, $user),
        ];
    }

    /**
     * The document a task points at, plus where that work lives.
     *
     * @return array{label: string, open_url: string}|null
     */
    protected function taskLinked(WarehouseTask $task, User $user): ?array
    {
        $source = $task->source;

        if ($source instanceof PurchaseOrder && $user->can('access-purchase-orders')) {
            return [
                'label' => $source->po_number,
                'open_url' => '/warehousing?tab=inbound&sub=po',
            ];
        }

        if ($source instanceof StockCountSession && $user->can('access-cycle-counts')) {
            return [
                'label' => ($source->reference ?? 'Count').' · '.ucfirst((string) $source->scope).' count',
                'open_url' => "/warehousing/counts/{$source->id}/sheet",
            ];
        }

        if ($source instanceof Delivery) {
            return [
                'label' => $source->delivery_number,
                'open_url' => '/deliveries',
            ];
        }

        return null;
    }

    /**
     * @return Collection<int, array{id: int, name: string}>
     */
    protected function taskAssignees(): Collection
    {
        return User::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name'])
            ->filter(fn (User $user) => $user->canAny(['access-tasks', 'manage-tasks', 'perform-tasks']))
            ->map(fn (User $user) => ['id' => $user->id, 'name' => $user->name])
            ->values();
    }

    /**
     * Per-person live load, so a supervisor can spot who is falling behind.
     *
     * @param  Collection<int, array{id: int, name: string}>  $assignees
     * @return Collection<int, array{id: int, name: string, open: int, overdue: int, done_week: int}>
     */
    protected function taskTeamLoad(Collection $assignees, $today): Collection
    {
        $key = fn ($row) => (string) $row->assigned_to_id;

        $live = WarehouseTask::query()
            ->whereIn('status', WarehouseTask::LIVE_STATUSES)
            ->selectRaw('assigned_to_id, COUNT(*) AS open_total')
            ->selectRaw(
                'COUNT(*) FILTER (WHERE due_at IS NOT NULL AND due_at < ?) AS overdue_total',
                [$today->toDateString()]
            )
            ->groupBy('assigned_to_id')
            ->get()
            ->keyBy($key);

        $doneWeek = WarehouseTask::query()
            ->where('status', WarehouseTask::STATUS_DONE)
            ->where('completed_at', '>=', now()->subDays(7))
            ->selectRaw('assigned_to_id, COUNT(*) AS done_total')
            ->groupBy('assigned_to_id')
            ->get()
            ->keyBy($key);

        return $assignees
            ->map(function (array $user) use ($live, $doneWeek) {
                $row = $live->get((string) $user['id']);
                $done = $doneWeek->get((string) $user['id']);

                return [
                    'id' => $user['id'],
                    'name' => $user['name'],
                    'open' => (int) ($row?->open_total ?? 0),
                    'overdue' => (int) ($row?->overdue_total ?? 0),
                    'done_week' => (int) ($done?->done_total ?? 0),
                ];
            })
            ->sortBy([
                ['overdue', 'desc'],
                ['open', 'desc'],
                ['name', 'asc'],
            ])
            ->values();
    }

    /**
     * Work the new-task dialog can point at, grouped by task type.
     *
     * @return array<string, Collection>
     */
    protected function taskOptions(): array
    {
        $putawayOrders = PurchaseOrder::query()
            ->whereIn('status', [PurchaseOrder::STATUS_PARTIAL, PurchaseOrder::STATUS_RECEIVED])
            ->with('supplier:id,name')
            ->orderByRaw('COALESCE(expected_delivery_date, order_date) DESC')
            ->limit(20)
            ->get()
            ->map(fn (PurchaseOrder $order) => [
                'value' => $order->id,
                'label' => $order->po_number.($order->supplier ? ' · '.$order->supplier->name : ''),
            ]);

        $counts = StockCountSession::query()
            ->where('status', StockCountSession::STATUS_OPEN)
            ->orderByDesc('id')
            ->limit(20)
            ->get()
            ->map(fn (StockCountSession $session) => [
                'value' => $session->id,
                'label' => ($session->reference ?? 'Count').' · '.ucfirst((string) $session->scope).' count',
            ]);

        $deliveryLoads = Delivery::query()
            ->whereIn('status', [Delivery::STATUS_PENDING, Delivery::STATUS_PICKED, Delivery::STATUS_PACKED])
            ->with('customer:id,name')
            ->orderBy('id')
            ->limit(20)
            ->get()
            ->map(fn (Delivery $delivery) => [
                'value' => $delivery->id,
                'label' => $delivery->delivery_number.($delivery->customer ? ' · '.$delivery->customer->name : ''),
            ]);

        return [
            'putaway' => $putawayOrders->values(),
            'count' => $counts->values(),
            'dispatch' => $deliveryLoads->values(),
        ];
    }

    /**
     * One count sheet drilled open inside the Counts tab. Counters stay blind:
     * expected and current quantities only travel to users who may post.
     *
     * @return array<string, mixed>|null
     */
    protected function countDetail(Request $request): ?array
    {
        $sessionId = (int) $request->input('count');

        if ($sessionId <= 0) {
            return null;
        }

        $session = StockCountSession::query()
            ->with(['location', 'createdBy:id,name', 'postedBy:id,name'])
            ->find($sessionId);

        if (! $session) {
            return null;
        }

        $lines = $session->lines()
            ->with(['product:id,name,sku', 'location.parent.parent', 'countedBy:id,name'])
            ->orderBy('id')
            ->get();

        $seesSystem = $request->user()->can('post-cycle-counts');

        $stockNow = collect();
        $allocationNow = collect();

        if ($seesSystem) {
            $productIds = $lines->pluck('product_id')->unique()->values();
            $locationIds = $lines->pluck('warehouse_location_id')->filter()->unique()->values();

            $stockNow = Stock::withoutGlobalScopes()
                ->whereIn('product_id', $productIds)
                ->pluck('current_stock', 'product_id');

            $allocationNow = StockLocationAllocation::query()
                ->whereIn('warehouse_location_id', $locationIds)
                ->whereIn('product_id', $productIds)
                ->get()
                ->keyBy(fn (StockLocationAllocation $allocation) => $allocation->warehouse_location_id.':'.$allocation->product_id);
        }

        $rows = $lines
            ->map(function (StockCountLine $line) use ($seesSystem, $stockNow, $allocationNow) {
                $current = null;

                if ($seesSystem) {
                    $current = $line->warehouse_location_id === null
                        ? Quantity::normalize($stockNow[$line->product_id] ?? 0)
                        : Quantity::normalize($allocationNow->get($line->warehouse_location_id.':'.$line->product_id)?->quantity ?? 0);
                }

                return [
                    'id' => $line->id,
                    'location' => $line->location?->path() ?? 'Whole store',
                    'product' => $line->product?->name ?? 'Unknown product',
                    'sku' => $line->product?->sku,
                    'counted_qty' => $line->counted_qty,
                    'counted_by' => $line->countedBy?->name,
                    'counted_by_id' => (int) $line->counted_by_id,
                    'counted_at' => $line->counted_at?->toDateTimeString(),
                    'system_qty' => $seesSystem ? Quantity::normalize($line->system_qty) : null,
                    'current_qty' => $current,
                    'moved' => $seesSystem && abs($current - Quantity::normalize($line->system_qty)) >= 0.0005,
                ];
            })
            ->values();

        $counted = $rows->whereNotNull('counted_qty');

        $summary = [
            'lines' => $rows->count(),
            'counted' => $counted->count(),
            'blank' => $rows->whereNull('counted_qty')->count(),
        ];

        if ($seesSystem) {
            $summary['variation'] = Quantity::normalize($counted
                ->sum(fn (array $row) => $row['counted_qty'] - $row['current_qty']));
            $summary['drifted'] = $rows->where('moved', true)->count();
        }

        return [
            'id' => $session->id,
            'reference' => $session->reference,
            'scope' => $session->scope,
            'scope_label' => match ($session->scope) {
                StockCountSession::SCOPE_ZONE => 'Zone '.($session->location?->path() ?? '—'),
                StockCountSession::SCOPE_BIN => 'Bin '.($session->location?->path() ?? '—'),
                default => 'Whole store',
            },
            'status' => $session->status,
            'notes' => $session->notes,
            'created_by' => $session->createdBy?->name,
            'created_at' => $session->created_at?->toDateTimeString(),
            'posted_by' => $session->postedBy?->name,
            'posted_at' => $session->posted_at?->toDateTimeString(),
            'lines' => $rows,
            'summary' => $summary,
            'blind' => ! $seesSystem,
            'self_counted_variance' => $seesSystem && $rows->contains(fn (array $row) => $row['counted_qty'] !== null
                && $row['current_qty'] !== null
                && abs(Quantity::normalize($row['counted_qty']) - Quantity::normalize($row['current_qty'])) >= 0.0005
                && $row['counted_by_id'] === (int) $request->user()->id),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    protected function inboundRow(PurchaseOrder $order, $today): array
    {
        $expected = $order->expected_delivery_date;
        $overdue = $expected && $expected->lt($today);

        $items = $order->items->map(function (PurchaseOrderItem $item) {
            $remaining = max(0, Quantity::normalize((float) $item->quantity_ordered - (float) $item->quantity_received));

            return [
                'id' => $item->id,
                'product_id' => (int) $item->product_id,
                'product' => $item->product?->name ?? 'Product',
                'sku' => $item->product?->sku,
                'tracks_batch' => (bool) ($item->product?->tracks_batch),
                'ordered' => Quantity::normalize($item->quantity_ordered),
                'received' => Quantity::normalize($item->quantity_received),
                'remaining' => $remaining,
                'unit_cost' => (float) $item->unit_cost,
                'line_total' => (float) $item->total_cost,
            ];
        })->values();

        $receipts = $order->receipts
            ->sortByDesc('id')
            ->values()
            ->map(fn ($receipt) => [
                'id' => $receipt->id,
                'at' => optional($receipt->received_at)->toDateTimeString(),
                'by' => $receipt->user?->name,
                'good' => Quantity::normalize($receipt->items->sum('quantity_good')),
                'damaged' => Quantity::normalize($receipt->items->sum('quantity_damaged')),
                'missing' => Quantity::normalize($receipt->items->sum('quantity_missing')),
                'delivery_cost' => $receipt->delivery_cost === null ? null : (float) $receipt->delivery_cost,
                'paid' => (bool) $receipt->delivery_cost_paid,
                'notes' => $receipt->notes,
            ]);

        $schedule = $order->deliverySchedule;

        return [
            'id' => $order->id,
            'number' => $order->po_number,
            'supplier' => $order->supplier?->name ?? 'Supplier',
            'supplier_phone' => $order->supplier?->phone,
            'supplier_email' => $order->supplier?->email,
            'emails' => $order->emails->map(fn ($email) => [
                'id' => $email->id,
                'sent_to' => $email->sent_to,
                'sent_by' => $email->sentBy?->name,
                'status' => $email->status,
                'error' => $email->error,
                'sent_at' => optional($email->created_at)->format('d M Y H:i'),
            ])->values(),
            'status' => $order->status,
            'expected' => optional($expected)->toDateString(),
            'overdue' => $overdue,
            'days' => $overdue ? (int) $expected->startOfDay()->diffInDays($today) : 0,
            'total' => (float) $order->total_amount,
            'schedule' => $schedule ? [
                'id' => $schedule->id,
                'label' => $schedule->cadenceLabel(),
                'next_expected' => optional($schedule->next_expected_date)->toDateString(),
            ] : null,
            'items_count' => $items->count(),
            'units_outstanding' => Quantity::normalize($items->sum('remaining')),
            'shortage_units' => Quantity::normalize($receipts->sum('missing')),
            'damaged_units' => Quantity::normalize($receipts->sum('damaged')),
            'items' => $items,
            'receipts' => $receipts,
            'received_at' => optional($order->received_at)->toDateTimeString(),
            'notes' => $order->notes,
        ];
    }
}
