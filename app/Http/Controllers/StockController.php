<?php

namespace App\Http\Controllers;

use App\Models\AdjustmentReason;
use App\Models\Branch;
use App\Models\Product;
use App\Models\Stock;
use App\Models\StockAdjustment;
use App\Support\StockLedger;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class StockController extends Controller
{
    /**
     * Display a listing of the resource (The Inventory Report).
     */
    public function index(Request $request)
    {
        // 1. Filtering Parameters
        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');
        $branchId = $request->input('branch_id');
        $stockStatus = $request->input('stock_status');

        // 2. Base Query with Relationships
        // Stocks are loaded with their related product and branch to display names/SKUs.
        $query = Stock::with(['product', 'branch']);

        // 3. Apply Search Filter
        if ($search) {
            $query->where(function ($q) use ($search) {
                // Search by Product name or SKU
                $q->orWhereHas('product', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%")
                    ->orWhere('sku', 'ilike', "%{$search}%")
                    ->orWhere('barcode', 'ilike', "%{$search}%"));
                // Search by Branch name or code
                $q->orWhereHas('branch', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%")
                    ->orWhere('code', 'ilike', "%{$search}%"));
            });
        }

        if ($branchId) {
            $query->where('stocks.branch_id', $branchId);
        }

        if ($stockStatus === 'low') {
            $query->whereColumn('stocks.current_stock', '<=', 'stocks.reorder_level')
                ->where('stocks.reorder_level', '>', 0);
        } elseif ($stockStatus === 'out') {
            $query->where('stocks.current_stock', '<=', 0);
        } elseif ($stockStatus === 'healthy') {
            $query->where('stocks.current_stock', '>', 0)
                ->where(function ($q) {
                    $q->where('stocks.reorder_level', '=', 0)
                        ->orWhereColumn('stocks.current_stock', '>', 'stocks.reorder_level');
                });
        }

        // 🟢 NEW: Calculate KPI Stats
        $totalStockValue = \App\Models\Stock::join('products', 'stocks.product_id', '=', 'products.id')
            ->sum(DB::raw('stocks.current_stock * products.buying_price'));

        $lowStockCount = \App\Models\Stock::whereColumn('current_stock', '<=', 'reorder_level')
            ->where('reorder_level', '>', 0)
            ->count();

        $outOfStockCount = \App\Models\Stock::where('current_stock', 0)->count();

        $stats = [
            'total_value' => $totalStockValue,
            'low_stock' => $lowStockCount,
            'out_of_stock' => $outOfStockCount,
        ];

        // 4. Apply Date Range Filter (Filter by the Stock record's last update time)
        if ($dateFrom || $dateTo) {
            // Ensure Carbon is imported if it's not already
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;

            if ($start && $end) {
                $query->whereBetween('stocks.updated_at', [$start, $end]);
            } elseif ($start) {
                $query->where('stocks.updated_at', '>=', $start);
            } elseif ($end) {
                $query->where('stocks.updated_at', '<=', $end);
            }
        }

        // 🛑 FIX: Fetch all necessary lookup data for the Stock Correction modal
        $branches = Branch::all(['id', 'name']);
        // Fetch products, combining name and SKU for better search/selection in the frontend
        $products = Product::all(['id', 'name', 'sku'])->map(function ($product) {
            $product->name = "{$product->name} ({$product->sku})"; // Format: Product Name (SKU)

            return $product;
        });
        $adjustmentReasons = AdjustmentReason::all(['id', 'name']);

        // 5. Counts
        $totalCount = Stock::count();
        $filteredCount = $query->count();

        // 6. Transformation Logic
        $transform = function (Stock $stock) {
            // Check if stock is below the reorder level to flag it
            $needsReorder = $stock->reorder_level > 0 && $stock->current_stock <= $stock->reorder_level;

            return [
                'id' => $stock->id,
                'product_id' => $stock->product_id,
                'branch_id' => $stock->branch_id,
                'current_stock' => $stock->current_stock,
                'reorder_level' => $stock->reorder_level,
                'reorder_quantity' => $stock->reorder_quantity,
                'needs_reorder' => $needsReorder,

                // Relationships for display in the ComplexTable
                'product' => [
                    'id' => $stock->product->id,
                    'name' => $stock->product->name,
                    'sku' => $stock->product->sku,
                ],
                'branch' => [
                    'id' => $stock->branch->id,
                    'name' => $stock->branch->name,
                    'code' => $stock->branch->code,
                ],
                'updated_at' => optional($stock->updated_at)->format('d M Y H:i'),
            ];
        };

        // 7. Pagination
        if ($perPage === -1) {
            $all = $query->latest('updated_at')->get()->map($transform);
            $stocks = [
                'data' => $all,
                'total' => $filteredCount,
                'per_page' => $perPage,
                'from' => $all->count() ? 1 : 0,
                'to' => $all->count(),
                'links' => [],
            ];
        } else {
            $paginator = $query->latest('updated_at')->paginate($perPage)->withQueryString();
            $paginator->getCollection()->transform($transform);
            $stocks = $paginator;
        }

        // 8. Render Inertia Page
        return Inertia::render('stocks/index', [
            'stocks' => $stocks,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo', 'branch_id', 'stock_status']),
            'totalCount' => $totalCount,
            'filteredCount' => $filteredCount,
            'lookupData' => compact('branches', 'products', 'adjustmentReasons'),
            'stats' => $stats,
        ]);
    }

    /**
     * Ledger history for one stock row, used by the inventory history drawer.
     */
    public function ledger(Request $request, Stock $stock)
    {
        abort_unless($request->user()->can('access-stock-adjustments'), 403);

        $entries = StockAdjustment::withoutGlobalScopes()
            ->where('product_id', $stock->product_id)
            ->where('branch_id', $stock->branch_id)
            ->with(['user:id,name', 'adjustmentReason:id,name'])
            ->latest('id')
            ->limit(100)
            ->get()
            ->map(fn (StockAdjustment $entry) => [
                'id' => $entry->id,
                'movement' => $entry->movement_type,
                'movement_label' => StockLedger::label($entry->movement_type),
                'source_type' => $entry->source_type,
                'source_id' => $entry->source_id,
                'type' => $entry->type,
                'quantity' => (float) $entry->quantity,
                'old_stock' => (float) $entry->old_stock,
                'new_stock' => (float) $entry->new_stock,
                'reason' => $entry->adjustmentReason?->name,
                'notes' => $entry->notes,
                'by' => $entry->user?->name,
                'at' => optional($entry->created_at)->format('d M Y H:i'),
            ]);

        return response()->json([
            'product' => $stock->product?->only(['name', 'sku']),
            'branch' => $stock->branch?->only(['name', 'code']),
            'current_stock' => (float) $stock->current_stock,
            'entries' => $entries,
        ]);
    }

    /**
     * Update the Reorder Policy for a specific Stock record.
     */
    public function update(Request $request, Stock $stock)
    {
        // 1. Validation
        // Only reorder fields are allowed to be updated directly
        $validated = $request->validate([
            'reorder_level' => 'required|numeric|min:0',
            'reorder_quantity' => 'required|numeric|min:0',
        ]);

        // 2. Update the Stock model
        $stock->update([
            'reorder_level' => $validated['reorder_level'],
            'reorder_quantity' => $validated['reorder_quantity'],
        ]);

        return back()->with(
            'success',
            "Reorder policy updated for {$stock->product?->name} at {$stock->branch?->name}."
        );
    }

    /**
     * Delete is NOT implemented for Stock records. They are deleted automatically
     * when the linked Product or Branch is deleted (cascade).
     * destroy() and bulkDelete() are omitted intentionally.
     */

    // --- Export Methods (Mimicking ProductController) ---

    /**
     * Handle single PDF export.
     */
    public function exportSinglePdf(Stock $stock)
    {
        $stock->load(['product', 'branch']);

        $pdf = Pdf::loadView('stocks.stock-single-policy', compact('stock'))
            ->setPaper('a4', 'portrait');

        return $pdf->stream("stock_card_{$stock->product->sku}.pdf");
    }

    /**
     * Single Excel
     */
    public function exportSingleExcel(Stock $stock)
    {
        $stock->load(['product', 'branch']);

        return Excel::download(
            new class($stock) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $stock;

                public function __construct($stock)
                {
                    $this->stock = $stock;
                }

                public function collection()
                {
                    $status = ($this->stock->reorder_level > 0 && $this->stock->current_stock <= $this->stock->reorder_level)
                        ? 'LOW STOCK' : 'OK';

                    return collect([[
                        'ID' => $this->stock->id,
                        'Branch' => $this->stock->branch->name ?? 'N/A',
                        'Product' => $this->stock->product->name ?? 'N/A',
                        'SKU' => $this->stock->product->sku ?? 'N/A',
                        'Current Stock' => $this->stock->current_stock,
                        'Reorder Level' => $this->stock->reorder_level,
                        'Reorder Qty' => $this->stock->reorder_quantity,
                        'Status' => $status,
                        'Last Updated' => optional($this->stock->updated_at)->format('d M Y H:i'),
                    ]]);
                }

                public function headings(): array
                {
                    return ['ID', 'Branch', 'Product', 'SKU', 'Current Stock', 'Reorder Level', 'Reorder Qty', 'Status', 'Last Updated'];
                }
            },
            "stock_card_{$stock->id}.xlsx"
        );
    }

    /**
     * Bulk PDF: Inventory Report
     */
    // 🟢 FIX: Accept $ids argument directly
    public function bulkExportPDF(Request $request)
    {
        // 🟢 FIX: Retrieve IDs from the query string request
        $ids = $request->input('ids');

        if (! $ids) {
            return back()->with('error', 'No inventory records selected.');
        }

        $idArray = explode(',', $ids);

        $stocks = Stock::whereIn('id', $idArray)
            ->with(['product', 'branch'])
            ->get();

        if ($stocks->isEmpty()) {
            return back()->with('error', 'Records not found.');
        }

        $pdf = Pdf::loadView('stocks.stocks-bulk-pdf', compact('stocks'))
            ->setPaper('a4', 'portrait');

        return $pdf->download('inventory_report.pdf');
    }

    /**
     * Bulk Excel: Inventory Report
     */
    // 🟢 FIX: Change ($ids) back to (Request $request)
    public function bulkExportExcel(Request $request)
    {
        // 🟢 FIX: Retrieve IDs from the query string request
        $ids = $request->input('ids');

        if (! $ids) {
            return back()->with('error', 'No inventory records selected.');
        }

        $idArray = explode(',', $ids);

        $stocks = Stock::whereIn('id', $idArray)
            ->with(['product', 'branch'])
            ->get();

        if ($stocks->isEmpty()) {
            return back()->with('error', 'Records not found.');
        }

        return Excel::download(
            new class($stocks) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\WithHeadings
            {
                protected $stocks;

                public function __construct($stocks)
                {
                    $this->stocks = $stocks;
                }

                public function collection()
                {
                    return $this->stocks->map(fn ($stock) => [
                        'ID' => $stock->id,
                        'Branch' => $stock->branch->name ?? 'N/A',
                        'Product' => $stock->product->name ?? 'N/A',
                        'SKU' => $stock->product->sku ?? 'N/A',
                        'Current Stock' => $stock->current_stock,
                        'Reorder Level' => $stock->reorder_level,
                        'Reorder Qty' => $stock->reorder_quantity,
                        'Status' => ($stock->reorder_level > 0 && $stock->current_stock <= $stock->reorder_level) ? 'LOW STOCK' : 'OK',
                        'Last Updated' => optional($stock->updated_at)->format('d M Y H:i'),
                    ]);
                }

                public function headings(): array
                {
                    return ['ID', 'Branch', 'Product', 'SKU', 'Current Stock', 'Reorder Level', 'Reorder Qty', 'Status', 'Last Updated'];
                }
            },
            'inventory_report.xlsx'
        );
    }

    // Import/Template methods are not applicable to the Stock table.
}
