<?php

namespace App\Http\Controllers;

use App\Models\Discount;
use App\Models\Product;
use App\Notifications\SystemAlert;
use App\Support\OfferPricing;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

class DiscountController extends Controller
{
    public function index()
    {
        return redirect()->route('products.index', ['tab' => 'discounts']);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'label' => 'required|string|max:80',
            'type' => 'required|in:percent,amount',
            'value' => 'required|numeric|min:0.01',
            'starts_at' => 'nullable|date',
            'ends_at' => 'nullable|date|after_or_equal:starts_at',
            'note' => 'nullable|string|max:500',
            'product_ids' => 'required|array|min:1',
            'product_ids.*' => 'integer|exists:products,id',
        ]);

        if ($validated['type'] === 'percent' && (float) $validated['value'] > 100) {
            throw ValidationException::withMessages([
                'value' => 'A percentage offer cannot exceed 100%.',
            ]);
        }

        $productIds = array_values(array_unique(array_map('intval', $validated['product_ids'])));
        $products = Product::whereIn('id', $productIds)->get(['id', 'name', 'retail_price']);

        if ($validated['type'] === 'amount') {
            $overpriced = $products->filter(
                fn (Product $p) => (float) $validated['value'] >= (float) $p->retail_price
            );
            if ($overpriced->isNotEmpty()) {
                throw ValidationException::withMessages([
                    'value' => 'The flat amount must be below the retail price of '.$overpriced->pluck('name')->join(', ').'.',
                ]);
            }
        }

        [$startsAt, $endsAt] = $this->window($validated['starts_at'] ?? null, $validated['ends_at'] ?? null);

        $this->assertNoOverlap($productIds, $startsAt, $endsAt, $products->pluck('name', 'id'));

        DB::beginTransaction();
        try {
            $discount = Discount::create([
                'label' => $validated['label'],
                'type' => $validated['type'],
                'value' => $validated['value'],
                'starts_at' => $startsAt,
                'ends_at' => $endsAt,
                'status' => Discount::STATUS_PENDING,
                'note' => $validated['note'] ?? null,
                'created_by' => Auth::id(),
            ]);

            $discount->products()->sync($productIds);

            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();
            report($e);

            return back()->with('error', 'Could not submit the offer. Nothing was saved.');
        }

        $this->notifyPermissionHolders(
            'approve-discount',
            'Offer awaiting approval',
            "{$discount->label} ({$discount->valueLabel()}) for {$products->count()} product(s) was submitted by ".Auth::user()->name.'.',
            route('products.index', ['tab' => 'discounts'])
        );

        return redirect()
            ->route('products.index', ['tab' => 'discounts'])
            ->with('success', "{$discount->label} submitted for approval.");
    }

    public function approve(Discount $discount)
    {
        if ($discount->status !== Discount::STATUS_PENDING) {
            return back()->with('error', "{$discount->label} is no longer awaiting approval.");
        }

        $discount->update([
            'status' => Discount::STATUS_APPROVED,
            'approved_by' => Auth::id(),
            'approved_at' => now(),
            'reject_reason' => null,
        ]);

        OfferPricing::flushCache();

        Notification::send(
            $discount->creator,
            new SystemAlert(
                'Offer approved',
                "{$discount->label} ({$discount->valueLabel()}) was approved by ".Auth::user()->name.'.',
                route('products.index', ['tab' => 'discounts'])
            )
        );

        return back()->with('success', "{$discount->label} approved and scheduled.");
    }

    public function reject(Request $request, Discount $discount)
    {
        if ($discount->status !== Discount::STATUS_PENDING) {
            return back()->with('error', "{$discount->label} is no longer awaiting approval.");
        }

        $validated = $request->validate([
            'reject_reason' => 'required|string|min:3|max:500',
        ]);

        $discount->update([
            'status' => Discount::STATUS_REJECTED,
            'reject_reason' => $validated['reject_reason'],
            'approved_by' => Auth::id(),
            'approved_at' => now(),
        ]);

        Notification::send(
            $discount->creator,
            new SystemAlert(
                'Offer rejected',
                "{$discount->label} was rejected: {$validated['reject_reason']}",
                route('products.index', ['tab' => 'discounts'])
            )
        );

        return back()->with('success', "{$discount->label} rejected.");
    }

    public function extend(Request $request, Discount $discount)
    {
        if (! in_array($discount->status, [Discount::STATUS_APPROVED, Discount::STATUS_EXPIRED], true)) {
            return back()->with('error', 'Only approved or expired offers can be extended.');
        }

        $validated = $request->validate([
            'ends_at' => 'required|date|after:now',
        ]);

        $endsAt = Carbon::parse($validated['ends_at'])->endOfDay();

        if ($discount->starts_at && $endsAt->lt($discount->starts_at)) {
            return back()->with('error', 'The new end date must be after the offer starts.');
        }

        $productIds = $discount->products()->pluck('products.id')->map(fn ($id) => (int) $id)->all();

        $this->assertNoOverlap(
            $productIds,
            $discount->starts_at,
            $endsAt,
            $discount->products()->pluck('name', 'products.id'),
            $discount->id
        );

        $discount->update([
            'ends_at' => $endsAt,
            'status' => Discount::STATUS_APPROVED,
        ]);

        OfferPricing::flushCache();

        Notification::send(
            $discount->creator,
            new SystemAlert(
                'Offer extended',
                "{$discount->label} now runs until ".$endsAt->format('d M Y').'.',
                route('products.index', ['tab' => 'discounts'])
            )
        );

        return back()->with('success', "{$discount->label} extended to ".$endsAt->format('d M Y').'.');
    }

    public function cancel(Discount $discount)
    {
        if (! in_array($discount->status, [Discount::STATUS_PENDING, Discount::STATUS_APPROVED], true)) {
            return back()->with('error', "{$discount->label} is already closed and cannot be cancelled.");
        }

        $discount->update(['status' => Discount::STATUS_CANCELLED]);
        OfferPricing::flushCache();

        if ($discount->creator && $discount->creator->id !== Auth::id()) {
            Notification::send(
                $discount->creator,
                new SystemAlert(
                    'Offer cancelled',
                    "{$discount->label} was cancelled by ".Auth::user()->name.'.',
                    route('products.index', ['tab' => 'discounts'])
                )
            );
        }

        return back()->with('success', "{$discount->label} cancelled.");
    }

    /**
     * @return array{0: Carbon|null, 1: Carbon|null}
     */
    private function window(?string $startsAt, ?string $endsAt): array
    {
        return [
            $startsAt ? Carbon::parse($startsAt)->startOfDay() : null,
            $endsAt ? Carbon::parse($endsAt)->endOfDay() : null,
        ];
    }

    /**
     * Refuse overlapping live or pending offers on the same product. Offers
     * may sit back-to-back; they just cannot share a moment.
     *
     * @param  array<int, int>  $productIds
     */
    private function assertNoOverlap(
        array $productIds,
        ?Carbon $startsAt,
        ?Carbon $endsAt,
        Collection $productNames,
        ?int $ignoreDiscountId = null
    ): void {
        $query = Discount::query()
            ->whereIn('status', [Discount::STATUS_PENDING, Discount::STATUS_APPROVED])
            ->whereHas('products', fn ($q) => $q->whereIn('products.id', $productIds))
            ->when($ignoreDiscountId, fn ($q) => $q->whereKeyNot($ignoreDiscountId))
            ->when($endsAt, fn ($q) => $q->where(fn ($sq) => $sq->whereNull('starts_at')->orWhere('starts_at', '<=', $endsAt)))
            ->when($startsAt, fn ($q) => $q->where(fn ($sq) => $sq->whereNull('ends_at')->orWhere('ends_at', '>=', $startsAt)))
            ->with(['products' => fn ($q) => $q->whereIn('products.id', $productIds)]);

        $conflicts = $query->get();

        if ($conflicts->isEmpty()) {
            return;
        }

        $names = $conflicts
            ->flatMap(fn (Discount $d) => $d->products->pluck('name'))
            ->unique()
            ->values();

        $labels = $conflicts->pluck('label')->unique()->join(', ');

        throw ValidationException::withMessages([
            'product_ids' => "{$names->join(', ')} already have a live or pending offer ({$labels}). One offer per product at a time; end or cancel it first, or pick a later window.",
        ]);
    }
}
