<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\StockSerial;
use App\Models\WarrantyClaim;
use App\Support\SaleStock;
use App\Support\StockLedger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Warranty desk: find a sold serial, open a repair or replacement claim, and
 * close it. Replacement stock is deducted through the ledger and carries the
 * original expiry, so a swap never silently extends the customer's cover.
 */
class WarrantyController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $branches = $this->branchOptions($user);
        $branchId = (int) ($request->input('branch_id') ?: ($user->isGlobal() ? 0 : $user->branch_id));

        if ($branchId && ! $branches->pluck('id')->contains($branchId)) {
            $branchId = 0;
        }

        $query = WarrantyClaim::query()
            ->with([
                'branch:id,name,code',
                'customer:id,name,number',
                'product:id,name,sku',
                'serial:id,serial_no,status',
                'replacement:id,serial_no,status',
                'openedBy:id,name',
            ])
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId));

        if ($search = trim((string) $request->input('search'))) {
            $query->where(function ($inner) use ($search) {
                $inner->where('claim_number', 'ilike', "%{$search}%")
                    ->orWhereHas('serial', fn ($q) => $q->where('serial_no', 'ilike', "%{$search}%"))
                    ->orWhereHas('replacement', fn ($q) => $q->where('serial_no', 'ilike', "%{$search}%"))
                    ->orWhereHas('customer', fn ($q) => $q->where('name', 'ilike', "%{$search}%"));
            });
        }

        if ($status = $request->input('status')) {
            if (in_array($status, WarrantyClaim::STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        $claims = $query->orderByDesc('opened_at')->orderByDesc('id')->limit(200)->get();

        return Inertia::render('warranty/index', [
            'claims' => $claims->map(fn (WarrantyClaim $claim) => $this->row($claim))->values(),
            'stats' => [
                'in_repair' => WarrantyClaim::query()->when($branchId, fn ($q) => $q->where('branch_id', $branchId))->where('status', WarrantyClaim::STATUS_IN_REPAIR)->count(),
                'resolved' => WarrantyClaim::query()->when($branchId, fn ($q) => $q->where('branch_id', $branchId))->where('status', WarrantyClaim::STATUS_RESOLVED)->count(),
                'replaced' => WarrantyClaim::query()->when($branchId, fn ($q) => $q->where('branch_id', $branchId))->where('type', WarrantyClaim::TYPE_REPLACEMENT)->count(),
            ],
            'branches' => $branches,
            'filters' => [
                'search' => $request->input('search'),
                'status' => $request->input('status'),
                'branch_id' => $branchId ?: null,
            ],
        ]);
    }

    /**
     * Resolve a serial to the unit, the sale it came from, and the spare
     * in-stock units that can take its place.
     */
    public function lookup(Request $request)
    {
        $data = $request->validate([
            'serial' => ['required', 'string', 'max:120'],
            'branch_id' => ['nullable', 'integer'],
        ]);

        $serial = strtoupper(trim($data['serial']));
        $unit = StockSerial::query()
            ->with([
                'product:id,name,sku',
                'branch:id,name,code',
                'posSaleItem.posSale:id,receipt_number,customer_id,created_at',
                'posSaleItem.posSale.customer:id,name,number',
            ])
            ->whereRaw('UPPER(stock_serials.serial_no) = ?', [$serial])
            ->first();

        if (! $unit) {
            throw ValidationException::withMessages([
                'serial' => 'No registered unit matches that serial number.',
            ]);
        }

        $this->assertBranch($request, (int) $unit->branch_id);

        if (($data['branch_id'] ?? null) && (int) $data['branch_id'] !== (int) $unit->branch_id) {
            throw ValidationException::withMessages([
                'serial' => 'That unit belongs to another branch.',
            ]);
        }

        $sale = $unit->posSaleItem?->posSale;
        $openClaim = WarrantyClaim::query()
            ->where('stock_serial_id', $unit->id)
            ->where('status', WarrantyClaim::STATUS_IN_REPAIR)
            ->first();

        $replacements = StockSerial::query()
            ->where('product_id', $unit->product_id)
            ->where('branch_id', $unit->branch_id)
            ->where('status', StockSerial::STATUS_IN_STOCK)
            ->where('id', '!=', $unit->id)
            ->orderBy('serial_no')
            ->limit(100)
            ->get(['id', 'serial_no']);

        $expires = $unit->warranty_expires_at;
        $active = $unit->status === StockSerial::STATUS_SOLD
            && $expires !== null
            && $expires->endOfDay()->isFuture();

        return [
            'unit' => [
                'id' => $unit->id,
                'serial_no' => $unit->serial_no,
                'status' => $unit->status,
                'product' => $unit->product?->name,
                'sku' => $unit->product?->sku,
                'branch' => $unit->branch?->name,
                'customer' => $sale?->customer?->name,
                'receipt_number' => $sale?->receipt_number,
                'sold_at' => $unit->sold_at?->format('Y-m-d'),
                'warranty_type' => $unit->warranty_type,
                'warranty_months' => $unit->warranty_months,
                'warranty_expires_at' => $expires?->format('Y-m-d'),
                'claimed_count' => $unit->claimed_count,
                'open_claim' => $openClaim ? $this->row($openClaim->load(['branch', 'product', 'serial', 'replacement', 'customer', 'openedBy'])) : null,
            ],
            'eligible' => $active && $openClaim === null,
            'reason' => match (true) {
                $openClaim !== null => 'This unit already has an open warranty claim.',
                $unit->status !== StockSerial::STATUS_SOLD => 'Only units still sold to a customer can be claimed. This unit is '.str_replace('_', ' ', $unit->status).'.',
                $expires === null => 'No warranty was recorded when this unit was sold.',
                $expires->endOfDay()->isPast() => 'The warranty expired on '.$expires->format('Y-m-d').'.',
                default => null,
            },
            'replacements' => $replacements->map(fn (StockSerial $replacement) => [
                'id' => $replacement->id,
                'serial_no' => $replacement->serial_no,
            ])->values(),
        ];
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'serial' => ['required', 'string', 'max:120'],
            'type' => ['required', Rule::in(WarrantyClaim::TYPES)],
            'replacement_serial_id' => ['nullable', 'integer', 'exists:stock_serials,id', 'required_if:type,'.WarrantyClaim::TYPE_REPLACEMENT],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $serial = strtoupper(trim($data['serial']));

        $claim = DB::transaction(function () use ($request, $data, $serial) {
            $unit = StockSerial::query()
                ->with(['product', 'posSaleItem.posSale'])
                ->whereRaw('UPPER(stock_serials.serial_no) = ?', [$serial])
                ->lockForUpdate()
                ->first();

            if (! $unit) {
                throw ValidationException::withMessages(['serial' => 'No registered unit matches that serial number.']);
            }

            $this->assertBranch($request, (int) $unit->branch_id);

            if ($unit->status !== StockSerial::STATUS_SOLD) {
                throw ValidationException::withMessages(['serial' => 'This unit is not sold, so it cannot be claimed.']);
            }

            if (! $unit->warranty_expires_at || $unit->warranty_expires_at->endOfDay()->isPast()) {
                throw ValidationException::withMessages(['serial' => 'This unit is outside its warranty window.']);
            }

            $open = WarrantyClaim::query()
                ->where('stock_serial_id', $unit->id)
                ->where('status', WarrantyClaim::STATUS_IN_REPAIR)
                ->lockForUpdate()
                ->exists();

            if ($open) {
                throw ValidationException::withMessages(['serial' => 'This unit already has an open claim.']);
            }

            $sale = $unit->posSaleItem?->posSale;

            $claim = WarrantyClaim::create([
                'branch_id' => $unit->branch_id,
                'customer_id' => $sale?->customer_id,
                'product_id' => $unit->product_id,
                'stock_serial_id' => $unit->id,
                'pos_sale_id' => $sale?->id,
                'opened_by' => $request->user()->id,
                'claim_number' => WarrantyClaim::nextNumber(),
                'type' => $data['type'],
                'status' => $data['type'] === WarrantyClaim::TYPE_REPAIR
                    ? WarrantyClaim::STATUS_IN_REPAIR
                    : WarrantyClaim::STATUS_RESOLVED,
                'opened_at' => now(),
                'closed_at' => $data['type'] === WarrantyClaim::TYPE_REPLACEMENT ? now() : null,
                'warranty_expires_at' => $unit->warranty_expires_at,
                'notes' => $data['notes'] ?? null,
            ]);

            $unit->increment('claimed_count');

            if ($data['type'] === WarrantyClaim::TYPE_REPAIR) {
                $unit->update(['status' => StockSerial::STATUS_IN_REPAIR]);

                return $claim;
            }

            $replacement = StockSerial::query()
                ->whereKey((int) $data['replacement_serial_id'])
                ->lockForUpdate()
                ->first();

            if (! $replacement
                || (int) $replacement->product_id !== (int) $unit->product_id
                || (int) $replacement->branch_id !== (int) $unit->branch_id
                || $replacement->status !== StockSerial::STATUS_IN_STOCK) {
                throw ValidationException::withMessages([
                    'replacement_serial_id' => 'Choose an in-stock unit of the same product at this branch.',
                ]);
            }

            $replacement->update([
                'status' => StockSerial::STATUS_SOLD,
                'pos_sale_item_id' => $unit->pos_sale_item_id,
                'sold_at' => now(),
                'warranty_type' => $unit->warranty_type,
                'warranty_months' => $unit->warranty_months,
                'warranty_expires_at' => $unit->warranty_expires_at,
                'claimed_count' => 0,
                'last_customer_return_id' => null,
            ]);

            $unit->update(['status' => StockSerial::STATUS_REPLACED]);

            $claim->update(['replacement_serial_id' => $replacement->id]);

            SaleStock::sell(
                $unit->product,
                (int) $unit->branch_id,
                1,
                StockLedger::WARRANTY_REPLACEMENT,
                $claim,
                null,
                "Warranty replacement {$claim->claim_number}",
                (int) $request->user()->id,
            );

            return $claim;
        });

        return back()->with('success', $claim->type === WarrantyClaim::TYPE_REPAIR
            ? "Claim {$claim->claim_number} opened — the unit is marked in repair."
            : "Claim {$claim->claim_number} resolved — replacement issued and stock deducted.");
    }

    public function resolve(Request $request, WarrantyClaim $claim)
    {
        $this->assertBranch($request, (int) $claim->branch_id);
        abort_unless($claim->status === WarrantyClaim::STATUS_IN_REPAIR, 422, 'Only a claim in repair can be resolved.');

        DB::transaction(function () use ($claim) {
            $claim->load('serial');

            if ($claim->serial && $claim->serial->status === StockSerial::STATUS_IN_REPAIR) {
                $claim->serial->update(['status' => StockSerial::STATUS_SOLD]);
            }

            $claim->update([
                'status' => WarrantyClaim::STATUS_RESOLVED,
                'closed_at' => now(),
            ]);
        });

        return back()->with('success', "Claim {$claim->claim_number} resolved — the unit is back with the customer.");
    }

    public function reject(Request $request, WarrantyClaim $claim)
    {
        $this->assertBranch($request, (int) $claim->branch_id);
        abort_unless($claim->status === WarrantyClaim::STATUS_IN_REPAIR, 422, 'Only a claim in repair can be rejected.');

        $data = $request->validate([
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        DB::transaction(function () use ($claim, $data) {
            $claim->load('serial');

            if ($claim->serial && $claim->serial->status === StockSerial::STATUS_IN_REPAIR) {
                $claim->serial->update(['status' => StockSerial::STATUS_SOLD]);
            }

            $claim->update([
                'status' => WarrantyClaim::STATUS_REJECTED,
                'closed_at' => now(),
                'notes' => $data['notes'] ?? $claim->notes,
            ]);
        });

        return back()->with('success', "Claim {$claim->claim_number} rejected — the unit is back with the customer.");
    }

    private function row(WarrantyClaim $claim): array
    {
        return [
            'id' => $claim->id,
            'claim_number' => $claim->claim_number,
            'type' => $claim->type,
            'status' => $claim->status,
            'branch' => $claim->branch?->name,
            'branch_code' => $claim->branch?->code,
            'customer' => $claim->customer?->name,
            'product' => $claim->product?->name,
            'sku' => $claim->product?->sku,
            'serial_no' => $claim->serial?->serial_no,
            'replacement_serial' => $claim->replacement?->serial_no,
            'warranty_expires_at' => $claim->warranty_expires_at?->format('Y-m-d'),
            'opened_at' => $claim->opened_at?->format('Y-m-d H:i'),
            'closed_at' => $claim->closed_at?->format('Y-m-d H:i'),
            'opened_by' => $claim->openedBy?->name,
            'notes' => $claim->notes,
        ];
    }

    private function assertBranch(Request $request, int $branchId): void
    {
        $user = $request->user();

        if (! $user->isGlobal() && (int) ($user->branch_id ?? 0) !== $branchId) {
            abort(403, 'That unit belongs to another branch.');
        }
    }

    private function branchOptions($user)
    {
        return Branch::query()
            ->where('is_active', true)
            ->when(! $user->isGlobal(), fn ($q) => $q->whereKey($user->branch_id ?? 0))
            ->orderBy('name')
            ->get(['id', 'name', 'code']);
    }
}
