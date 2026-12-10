<?php

namespace App\Http\Controllers;

use App\Models\Delivery;
use App\Models\Driver;
use App\Models\Invoice;
use App\Models\Vehicle;
use App\Support\DeliveryPlanner;
use App\Support\Quantity;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

/**
 * Customer delivery board: pick from bins, pack, assign a driver and vehicle,
 * then record proof of delivery. Stock already left the shelves at sale time.
 */
class DeliveryController extends Controller
{
    public function index(Request $request)
    {
        $search = trim((string) $request->input('q', ''));

        $query = Delivery::query()
            ->with([
                'customer:id,name,number',
                'invoice:id,invoice_number',
                'sale:id,reference_no',
                'driver:id,name,phone',
                'vehicle:id,name,plate_number',
                'pickedBy:id,name',
                'packedBy:id,name',
                'deliveredBy:id,name',
                'lines:id,delivery_id,product_id,product_name,product_sku,quantity',
                'pickLines:id,delivery_id,delivery_line_id,product_id,warehouse_location_id,location_label,quantity,picked_quantity',
            ])
            ->when($search !== '', function ($builder) use ($search) {
                $like = '%'.$search.'%';
                $builder->where(function ($inner) use ($like) {
                    $inner->where('delivery_number', 'like', $like)
                        ->orWhere('delivery_address', 'like', $like)
                        ->orWhere('contact_name', 'like', $like)
                        ->orWhere('contact_phone', 'like', $like)
                        ->orWhereHas('customer', fn ($customer) => $customer->where('name', 'like', $like));
                });
            });

        $board = (clone $query)
            ->whereIn('status', [Delivery::STATUS_PENDING, Delivery::STATUS_PICKED, Delivery::STATUS_PACKED])
            ->orderByRaw('CASE status WHEN ? THEN 0 WHEN ? THEN 1 ELSE 2 END', [
                Delivery::STATUS_PENDING,
                Delivery::STATUS_PICKED,
            ])
            ->orderByRaw('scheduled_for IS NULL')
            ->orderBy('scheduled_for')
            ->orderBy('created_at')
            ->limit(60)
            ->get()
            ->map(fn (Delivery $delivery) => $this->row($delivery))
            ->values();

        $history = (clone $query)
            ->where('status', Delivery::STATUS_DELIVERED)
            ->orderByDesc('delivered_at')
            ->paginate(15)
            ->withQueryString()
            ->through(fn (Delivery $delivery) => $this->row($delivery));

        return Inertia::render('deliveries/index', [
            'board' => $board,
            'history' => $history,
            'stats' => [
                'pending' => Delivery::where('status', Delivery::STATUS_PENDING)->count(),
                'picked' => Delivery::where('status', Delivery::STATUS_PICKED)->count(),
                'packed' => Delivery::where('status', Delivery::STATUS_PACKED)->count(),
                'delivered_today' => Delivery::where('status', Delivery::STATUS_DELIVERED)
                    ->whereDate('delivered_at', now()->toDateString())
                    ->count(),
            ],
            'drivers' => Driver::query()
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'phone'])
                ->map(fn (Driver $driver) => [
                    'id' => $driver->id,
                    'name' => $driver->name,
                    'phone' => $driver->phone,
                ]),
            'vehicles' => Vehicle::query()
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'plate_number', 'type'])
                ->map(fn (Vehicle $vehicle) => [
                    'id' => $vehicle->id,
                    'name' => $vehicle->name,
                    'plate' => $vehicle->plate_number,
                    'type' => $vehicle->type,
                ]),
            'filters' => ['q' => $search],
            'can' => [
                'pickPack' => $request->user()->can('perform-pick-pack'),
                'viewInvoices' => $request->user()->can('access-invoices'),
            ],
        ]);
    }

    public function storeForInvoice(Request $request, Invoice $invoice)
    {
        if ($invoice->status !== 'posted') {
            return back()->with('error', 'Post the invoice before scheduling its delivery.');
        }

        if ($invoice->customer?->isSystemRecord()) {
            return back()->with('error', 'Walk-in sales are collected at the counter.');
        }

        if (Delivery::where('invoice_id', $invoice->id)->exists()) {
            return back()->with('error', 'This invoice already has a delivery load.');
        }

        $data = $request->validate([
            'address' => ['required', 'string', 'max:255'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'contact_phone' => ['nullable', 'string', 'max:30'],
            'scheduled_for' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        DB::transaction(function () use ($request, $invoice, $data) {
            DeliveryPlanner::createFromInvoice($invoice, [
                'address' => $data['address'],
                'contact_name' => $data['contact_name'] ?? $invoice->customer?->name,
                'contact_phone' => $data['contact_phone'] ?? $invoice->customer?->number,
                'scheduled_for' => $data['scheduled_for'] ?? null,
                'notes' => $data['notes'] ?? null,
                'created_by_id' => $request->user()->id,
            ]);
        });

        $this->notifyPermissionHolders(
            'perform-pick-pack',
            'New delivery load',
            "{$invoice->invoice_number} · {$invoice->customer?->name} is ready to pick.",
            route('deliveries.index'),
        );

        return back()->with('success', 'Delivery load created — pick it from the deliveries board.');
    }

    public function startPick(Request $request, Delivery $delivery)
    {
        if ($delivery->status !== Delivery::STATUS_PENDING) {
            throw ValidationException::withMessages([
                'delivery' => 'Only pending loads can be picked.',
            ]);
        }

        $count = DeliveryPlanner::generatePickList($delivery, $request->boolean('regenerate'));

        return back()->with(
            'success',
            $count === 1 ? 'Pick list ready — 1 bin line to collect.' : "Pick list ready — {$count} bin lines to collect.",
        );
    }

    public function confirmPick(Request $request, Delivery $delivery)
    {
        if ($delivery->status !== Delivery::STATUS_PENDING) {
            throw ValidationException::withMessages([
                'delivery' => 'This pick list is already confirmed.',
            ]);
        }

        $data = $request->validate([
            'lines' => ['required', 'array'],
            'lines.*.id' => ['required', 'integer'],
            'lines.*.picked_quantity' => ['required', 'numeric', 'min:0'],
        ]);

        $lines = $delivery->pickLines()->with('product.unit')->get();

        if ($lines->isEmpty()) {
            throw ValidationException::withMessages([
                'lines' => 'Generate the pick list before confirming it.',
            ]);
        }

        $submitted = collect($data['lines'])->keyBy('id');
        $shortfalls = [];
        $updates = [];

        foreach ($lines as $line) {
            $picked = Quantity::normalize((float) ($submitted->get($line->id)['picked_quantity'] ?? 0));
            $needed = Quantity::normalize((float) $line->quantity);

            if ($line->product) {
                Quantity::guardProduct($line->product, $picked, 'lines', $line->product->name);
            }

            if ($picked > $needed + 0.0005) {
                throw ValidationException::withMessages([
                    'lines' => ($line->product?->name ?? 'Product').': cannot pick more than the '.Quantity::format($needed).' on the list.',
                ]);
            }

            if (abs($picked - $needed) >= 0.0005) {
                $shortfalls[] = ($line->product?->name ?? 'Product').' ('.Quantity::format($picked).' of '.Quantity::format($needed).')';
            }

            $updates[$line->id] = $picked;
        }

        if ($shortfalls !== []) {
            throw ValidationException::withMessages([
                'lines' => 'Every unit must be picked before confirming. Short: '.implode(', ', $shortfalls).'.',
            ]);
        }

        DB::transaction(function () use ($delivery, $updates, $request) {
            foreach ($updates as $id => $picked) {
                $delivery->pickLines()->whereKey($id)->update(['picked_quantity' => $picked]);
            }

            $delivery->update([
                'status' => Delivery::STATUS_PICKED,
                'picked_at' => now(),
                'picked_by_id' => $request->user()->id,
            ]);
        });

        return back()->with('success', 'Picks confirmed — the load can be packed.');
    }

    public function pack(Request $request, Delivery $delivery)
    {
        if ($delivery->status === Delivery::STATUS_PENDING) {
            throw ValidationException::withMessages([
                'pack' => 'Confirm the picks before packing this load.',
            ]);
        }

        if (in_array($delivery->status, [Delivery::STATUS_PACKED, Delivery::STATUS_DELIVERED], true)) {
            throw ValidationException::withMessages([
                'delivery' => 'This load is already packed.',
            ]);
        }

        $data = $request->validate([
            'boxes' => ['required', 'integer', 'min:1', 'max:9999'],
            'sealed' => ['required', 'boolean'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        if (! (bool) $data['sealed']) {
            throw ValidationException::withMessages([
                'sealed' => 'Seal the packages before marking this load packed.',
            ]);
        }

        $delivery->update([
            'status' => Delivery::STATUS_PACKED,
            'packed_at' => now(),
            'packed_by_id' => $request->user()->id,
            'pack_boxes' => (int) $data['boxes'],
            'pack_sealed' => true,
            'pack_notes' => isset($data['notes']) && $data['notes'] !== '' ? $data['notes'] : null,
        ]);

        return back()->with('success', 'Load packed — assign a driver and vehicle next.');
    }

    public function assign(Request $request, Delivery $delivery)
    {
        if (! in_array($delivery->status, [Delivery::STATUS_PICKED, Delivery::STATUS_PACKED], true)) {
            throw ValidationException::withMessages([
                'delivery' => 'Pack the load before assigning a driver.',
            ]);
        }

        $data = $request->validate([
            'driver_id' => ['required', 'exists:drivers,id'],
            'vehicle_id' => ['required', 'exists:vehicles,id'],
        ]);

        $delivery->update([
            'driver_id' => (int) $data['driver_id'],
            'vehicle_id' => (int) $data['vehicle_id'],
        ]);

        return back()->with('success', 'Driver and vehicle assigned.');
    }

    public function deliver(Request $request, Delivery $delivery)
    {
        if ($delivery->status !== Delivery::STATUS_PACKED) {
            throw ValidationException::withMessages([
                'delivery' => 'Only packed loads can be marked delivered.',
            ]);
        }

        if (! $delivery->driver_id || ! $delivery->vehicle_id) {
            throw ValidationException::withMessages([
                'assignment' => 'Assign a driver and vehicle before marking this load delivered.',
            ]);
        }

        $data = $request->validate([
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $delivery->update([
            'status' => Delivery::STATUS_DELIVERED,
            'delivered_at' => now(),
            'delivered_by_id' => $request->user()->id,
            'notes' => $data['notes'] ?? $delivery->notes,
        ]);

        return back()->with('success', 'Delivery completed — proof of delivery recorded.');
    }

    /**
     * @return array<string, mixed>
     */
    private function row(Delivery $delivery): array
    {
        $picks = $delivery->pickLines;

        return [
            'id' => $delivery->id,
            'number' => $delivery->delivery_number,
            'status' => $delivery->status,
            'status_label' => $delivery->statusLabel(),
            'customer' => [
                'id' => $delivery->customer?->id,
                'name' => $delivery->customer?->name,
                'number' => $delivery->customer?->number,
            ],
            'address' => $delivery->delivery_address,
            'contact_name' => $delivery->contact_name,
            'contact_phone' => $delivery->contact_phone,
            'scheduled_for' => $delivery->scheduled_for?->toDateString(),
            'notes' => $delivery->notes,
            'created_at' => $delivery->created_at?->toDateTimeString(),
            'invoice_id' => $delivery->invoice_id,
            'invoice_number' => $delivery->invoice?->invoice_number,
            'sale_id' => $delivery->sale_id,
            'sale_reference' => $delivery->sale?->reference_no,
            'lines' => $delivery->lines->map(fn ($line) => [
                'id' => $line->id,
                'product_id' => $line->product_id,
                'name' => $line->product_name,
                'sku' => $line->product_sku,
                'quantity' => (float) $line->quantity,
            ])->values(),
            'picks' => $picks->map(fn ($pick) => [
                'id' => $pick->id,
                'delivery_line_id' => $pick->delivery_line_id,
                'product_id' => $pick->product_id,
                'location' => $pick->location_label,
                'quantity' => (float) $pick->quantity,
                'picked_quantity' => $pick->picked_quantity === null ? null : (float) $pick->picked_quantity,
            ])->values(),
            'picked_at' => $delivery->picked_at?->toDateTimeString(),
            'picked_by' => $delivery->pickedBy?->name,
            'packed_at' => $delivery->packed_at?->toDateTimeString(),
            'packed_by' => $delivery->packedBy?->name,
            'pack_boxes' => $delivery->pack_boxes,
            'pack_sealed' => (bool) $delivery->pack_sealed,
            'pack_notes' => $delivery->pack_notes,
            'driver' => $delivery->driver ? [
                'id' => $delivery->driver->id,
                'name' => $delivery->driver->name,
                'phone' => $delivery->driver->phone,
            ] : null,
            'vehicle' => $delivery->vehicle ? [
                'id' => $delivery->vehicle->id,
                'name' => $delivery->vehicle->name,
                'plate' => $delivery->vehicle->plate_number,
            ] : null,
            'delivered_at' => $delivery->delivered_at?->toDateTimeString(),
            'delivered_by' => $delivery->deliveredBy?->name,
        ];
    }
}
