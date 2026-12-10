<?php

namespace App\Http\Controllers;

use App\Models\StockCountLine;
use App\Models\StockCountSession;
use App\Models\WarehouseLocation;
use App\Support\CycleCountPost;
use App\Support\CycleCountSheet;
use App\Support\Quantity;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/**
 * Cycle count sessions: open a blind sheet, print it, record counted
 * quantities, cancel it, or post its variances through the stock ledger.
 */
class StockCountController extends Controller
{
    public function store(Request $request)
    {
        $data = $request->validate([
            'scope' => ['required', Rule::in(StockCountSession::SCOPES)],
            'warehouse_location_id' => ['nullable', 'integer'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $locationId = $this->scopeLocation(
            $data['scope'],
            $data['warehouse_location_id'] ?? null,
        );

        try {
            $session = CycleCountSheet::open(
                $data['scope'],
                $locationId,
                $data['notes'] ?? null,
                $request->user()->id,
            );
        } catch (RuntimeException $exception) {
            throw ValidationException::withMessages([
                'scope' => $exception->getMessage(),
            ]);
        }

        // Land back on the board: the sheet is a PDF, so the row offers the
        // print action instead of hijacking the Inertia visit.
        $lines = $session->lines()->count();

        return redirect()
            ->route('warehousing.index', ['tab' => 'counts'])
            ->with(
                'success',
                "Count sheet {$session->reference} is ready with {$lines} line".($lines === 1 ? '' : 's').' — print it from the list.',
            );
    }

    public function sheet(Request $request, StockCountSession $stockCountSession)
    {
        $stockCountSession->load([
            'location',
            'createdBy',
            'lines.product',
            'lines.location.parent.parent',
        ]);

        $lines = $stockCountSession->lines
            ->sortBy(fn (StockCountLine $line) => sprintf(
                '%s %s',
                $line->location?->path() ?? 'Whole store',
                $line->product?->name ?? '',
            ))
            ->values();

        $pdf = Pdf::loadView('warehouse.count-sheet', [
            'session' => $stockCountSession,
            'lines' => $lines,
        ]);

        return $pdf->stream('count-sheet-'.$stockCountSession->reference.'.pdf');
    }

    public function saveLines(Request $request, StockCountSession $stockCountSession)
    {
        abort_unless(
            $stockCountSession->status === StockCountSession::STATUS_OPEN,
            422,
            'Only an open count can be edited.',
        );

        $data = $request->validate([
            'lines' => ['required', 'array'],
            'lines.*.id' => ['required', 'integer'],
            'lines.*.counted_qty' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
        ]);

        $lines = $stockCountSession->lines()->get()->keyBy('id');

        $unknown = collect($data['lines'])
            ->pluck('id')
            ->reject(fn ($id) => $lines->has((int) $id));

        if ($unknown->isNotEmpty()) {
            throw ValidationException::withMessages([
                'lines' => 'This sheet does not contain those lines.',
            ]);
        }

        $now = now();
        $userId = (int) $request->user()->id;
        $counted = 0;

        foreach ($data['lines'] as $input) {
            $line = $lines->get((int) $input['id']);
            $value = $input['counted_qty'] ?? null;

            if ($value !== null) {
                $line->loadMissing('product.unit');
                if ($line->product) {
                    Quantity::guardProduct($line->product, $value, 'lines', $line->product->name);
                }
                $value = Quantity::normalize($value);
                $counted++;
            }

            $line->update([
                'counted_qty' => $value,
                'counted_by_id' => $value === null ? null : $userId,
                'counted_at' => $value === null ? null : $now,
            ]);
        }

        return back()->with(
            'success',
            "{$counted} of {$lines->count()} lines counted.",
        );
    }

    public function post(Request $request, StockCountSession $stockCountSession)
    {
        try {
            $moves = CycleCountPost::post($stockCountSession, (int) $request->user()->id);
        } catch (RuntimeException $exception) {
            return back()->with('error', $exception->getMessage());
        }

        return redirect()
            ->route('warehousing.index', [
                'tab' => 'counts',
                'sub' => 'history',
                'count' => $stockCountSession->id,
            ])
            ->with(
                'success',
                "Count {$stockCountSession->reference} posted — {$moves} stock movement".($moves === 1 ? '' : 's').' written.',
            );
    }

    public function cancel(Request $request, StockCountSession $stockCountSession)
    {
        abort_unless(
            $stockCountSession->status === StockCountSession::STATUS_OPEN,
            422,
            'Only an open count can be cancelled.',
        );

        $stockCountSession->update([
            'status' => StockCountSession::STATUS_CANCELLED,
        ]);

        return back()->with(
            'success',
            "Count {$stockCountSession->reference} cancelled.",
        );
    }

    private function scopeLocation(
        string $scope,
        mixed $locationId,
    ): ?int {
        if ($scope === StockCountSession::SCOPE_PRODUCT) {
            return null;
        }

        $requiredKind = $scope === StockCountSession::SCOPE_BIN
            ? WarehouseLocation::KIND_BIN
            : WarehouseLocation::KIND_ZONE;

        $location = WarehouseLocation::query()
            ->whereKey((int) $locationId)
            ->first();

        if (! $location || $location->kind !== $requiredKind) {
            throw ValidationException::withMessages([
                'warehouse_location_id' => $requiredKind === WarehouseLocation::KIND_BIN
                    ? 'Choose an existing bin.'
                    : 'Choose an existing zone.',
            ]);
        }

        return (int) $location->id;
    }
}
