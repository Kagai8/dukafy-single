<?php

namespace App\Http\Controllers;

use App\Models\StockTransferItem;
use App\Support\WarehouseScope;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Maatwebsite\Excel\Facades\Excel;

class StockTransferItemController extends Controller
{
    public function index(Request $request)
    {
        // Pack branches read finished loads from the dispatch history; report
        // users who cannot open the board keep this screen.
        if (WarehouseScope::replacesTransferScreens($request->user())) {
            return redirect('/warehousing?tab=dispatch&sub=history');
        }

        $search = $request->input('search');
        $perPage = (int) ($request->input('perPage', 10));
        $dateFrom = $request->input('dateFrom');
        $dateTo = $request->input('dateTo');

        $query = StockTransferItem::with(['product', 'stockTransfer.sourceBranch', 'stockTransfer.destinationBranch'])
            ->when(! $request->user()->isGlobal(), function ($q) use ($request) {
                $q->whereHas('stockTransfer', function ($t) use ($request) {
                    $t->where(function ($w) use ($request) {
                        $w->where('source_branch_id', $request->user()->branch_id)
                            ->orWhere('destination_branch_id', $request->user()->branch_id);
                    });
                });
            });

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->whereHas('product', fn ($sq) => $sq->where('name', 'ilike', "%{$search}%")->orWhere('sku', 'ilike', "%{$search}%")->orWhere('barcode', 'ilike', "%{$search}%"))
                    ->orWhereHas('stockTransfer', fn ($sq) => $sq->where('reference', 'ilike', "%{$search}%"));
            });
        }

        if ($dateFrom || $dateTo) {
            $start = $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : null;
            $end = $dateTo ? Carbon::parse($dateTo)->endOfDay() : null;
            $query->whereHas('stockTransfer', function ($q) use ($start, $end) {
                if ($start && $end) {
                    $q->whereBetween('transfer_date', [$start, $end]);
                } elseif ($start) {
                    $q->whereDate('transfer_date', '>=', $start);
                } elseif ($end) {
                    $q->whereDate('transfer_date', '<=', $end);
                }
            });
        }

        $totalCount = $query->count();

        $transform = function ($item) {
            return [
                'id' => $item->id,
                'transfer_reference' => $item->stockTransfer->reference ?? 'N/A',
                'transfer_status' => $item->stockTransfer->status ?? 'unknown',
                // 🟢 FIX: Use ?-> before format() to prevent crashing on null dates
                'transfer_date' => $item->stockTransfer?->transfer_date?->format('d M Y') ?? 'N/A',
                'source_branch' => $item->stockTransfer->sourceBranch->name ?? 'N/A',
                'destination_branch' => $item->stockTransfer->destinationBranch->name ?? 'N/A',
                'product_name' => $item->product->name ?? 'Deleted Product',
                'product_sku' => $item->product->sku ?? 'N/A',
                'quantity' => $item->quantity,
            ];
        };

        if ($perPage === -1) {
            $items = $query->latest()->get()->map($transform);
            $result = ['data' => $items, 'total' => $totalCount, 'per_page' => $perPage, 'from' => 1, 'to' => $totalCount, 'links' => []];
        } else {
            $result = $query->latest()->paginate($perPage)->withQueryString();
            $result->getCollection()->transform($transform);
        }

        return Inertia::render('stock-transfer-items/index', [
            'items' => $result,
            'filters' => $request->only(['search', 'perPage', 'dateFrom', 'dateTo']),
        ]);
    }

    // 🟢 BULK PDF EXPORT
    public function bulkExportPdf(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $items = StockTransferItem::whereIn('id', $ids)
            ->with(['product', 'stockTransfer.sourceBranch', 'stockTransfer.destinationBranch'])
            ->when(! $request->user()->isGlobal(), function ($q) use ($request) {
                $q->whereHas('stockTransfer', function ($t) use ($request) {
                    $t->where(function ($w) use ($request) {
                        $w->where('source_branch_id', $request->user()->branch_id)
                            ->orWhere('destination_branch_id', $request->user()->branch_id);
                    });
                });
            })
            ->latest()
            ->get();

        if ($items->isEmpty()) {
            return back()->with('error', 'No items selected.');
        }

        $pdf = Pdf::loadView('stock-transfer-items.bulk-pdf', ['items' => $items, 'date_from' => null, 'date_to' => null])
            ->setPaper('a4', 'landscape');

        return $pdf->download('stock_movement_selection.pdf');
    }

    // 🟢 BULK EXCEL EXPORT
    public function bulkExportExcel(Request $request)
    {
        $ids = array_values(array_filter(explode(',', (string) $request->input('ids', '')), fn ($id) => $id !== ''));
        $items = StockTransferItem::whereIn('id', $ids)
            ->with(['product', 'stockTransfer.sourceBranch', 'stockTransfer.destinationBranch'])
            ->when(! $request->user()->isGlobal(), function ($q) use ($request) {
                $q->whereHas('stockTransfer', function ($t) use ($request) {
                    $t->where(function ($w) use ($request) {
                        $w->where('source_branch_id', $request->user()->branch_id)
                            ->orWhere('destination_branch_id', $request->user()->branch_id);
                    });
                });
            })
            ->latest()
            ->get();

        if ($items->isEmpty()) {
            return back()->with('error', 'No items selected.');
        }

        return Excel::download(new class($items) implements \Maatwebsite\Excel\Concerns\FromCollection, \Maatwebsite\Excel\Concerns\ShouldAutoSize, \Maatwebsite\Excel\Concerns\WithHeadings
        {
            protected $items;

            public function __construct($items)
            {
                $this->items = $items;
            }

            public function collection()
            {
                return $this->items->map(fn ($item) => [
                    'Date' => $item->stockTransfer->transfer_date?->format('Y-m-d'),
                    'Ref' => $item->stockTransfer->reference ?? '-',
                    'Status' => strtoupper($item->stockTransfer->status ?? ''),
                    'Product' => $item->product->name ?? '-',
                    'SKU' => $item->product->sku ?? '-',
                    'From' => $item->stockTransfer->sourceBranch->name ?? '-',
                    'To' => $item->stockTransfer->destinationBranch->name ?? '-',
                    'Qty' => $item->quantity,
                ]);
            }

            public function headings(): array
            {
                return ['Date', 'Reference', 'Status', 'Product', 'SKU', 'From', 'To', 'Qty'];
            }
        }, 'stock_movement_selection.xlsx');
    }
}
