<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Driver;
use App\Models\StockTransfer;
use App\Models\Vehicle;
use App\Models\VehicleAssignment;
use App\Models\VehicleFuelEntry;
use App\Support\ExpenseLedger;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Fleet board: vehicles (company-wide or branch), drivers without logins,
 * daily driver assignments and the per-vehicle fuel float.
 */
class FleetController extends Controller
{
    protected const TABS = [
        ['id' => 'vehicles', 'label' => 'Vehicles', 'icon' => 'Truck'],
        ['id' => 'drivers', 'label' => 'Drivers', 'icon' => 'Users'],
        ['id' => 'assignments', 'label' => 'Assignments', 'icon' => 'CalendarClock'],
        ['id' => 'fuel', 'label' => 'Fuel', 'icon' => 'Fuel'],
    ];

    public function index(Request $request): Response
    {
        $user = $request->user();
        $today = Carbon::today();
        $todayString = $today->toDateString();

        $vehicles = Vehicle::query()
            ->visibleTo($user)
            ->with('branch:id,name,code')
            ->orderBy('name')
            ->get();

        $vehicleIds = $vehicles->pluck('id');

        $fuelSums = VehicleFuelEntry::query()
            ->whereIn('vehicle_id', $vehicleIds)
            ->selectRaw(
                'vehicle_id, '
                ."SUM(CASE WHEN entry_type IN ('".VehicleFuelEntry::TYPE_START_AMOUNT."','".VehicleFuelEntry::TYPE_TOP_UP."') THEN amount ELSE 0 END) AS handed_out, "
                ."SUM(CASE WHEN entry_type = '".VehicleFuelEntry::TYPE_CHANGE."' THEN amount ELSE 0 END) AS returned"
            )
            ->groupBy('vehicle_id')
            ->get()
            ->keyBy('vehicle_id');

        $assignments = VehicleAssignment::query()
            ->whereIn('vehicle_id', $vehicleIds)
            ->where('assignment_date', '>=', $today->copy()->subDays(30)->toDateString())
            ->with(['vehicle:id,name,plate_number', 'driver:id,name,phone'])
            ->orderBy('assignment_date')
            ->orderBy('id')
            ->get();

        $todayAssignments = $assignments->filter(
            fn (VehicleAssignment $assignment) => $assignment->assignment_date->toDateString() === $todayString
        );

        $drivers = Driver::query()->orderBy('name')->get();

        $since = $today->copy()->subDays(30)->toDateString();

        $vehicleDispatches = StockTransfer::query()
            ->whereIn('vehicle_id', $vehicleIds)
            ->whereIn('status', ['sent', 'received'])
            ->whereRaw('COALESCE(delivery_time, transfer_date) >= ?', [$since])
            ->selectRaw('vehicle_id, COUNT(*) AS served')
            ->groupBy('vehicle_id')
            ->pluck('served', 'vehicle_id');

        $driverDispatches = StockTransfer::query()
            ->whereIn('driver_id', $drivers->pluck('id'))
            ->whereIn('status', ['sent', 'received'])
            ->whereRaw('COALESCE(delivery_time, transfer_date) >= ?', [$since])
            ->selectRaw('driver_id, COUNT(*) AS served')
            ->groupBy('driver_id')
            ->pluck('served', 'driver_id');

        $fuelType = (string) $request->input('fuel_type', '');
        $fuelVehicle = (int) $request->input('fuel_vehicle', 0);
        $fuelFrom = $request->input('fuel_from');
        $fuelTo = $request->input('fuel_to');

        $fuelEntries = VehicleFuelEntry::query()
            ->whereIn('vehicle_id', $vehicleIds)
            ->with(['vehicle:id,name,plate_number', 'user:id,name'])
            ->when($fuelVehicle > 0, fn ($query) => $query->where('vehicle_id', $fuelVehicle))
            ->when(in_array($fuelType, VehicleFuelEntry::TYPES, true), fn ($query) => $query->where('entry_type', $fuelType))
            ->when($fuelFrom, fn ($query) => $query->whereDate('entry_date', '>=', $fuelFrom))
            ->when($fuelTo, fn ($query) => $query->whereDate('entry_date', '<=', $fuelTo))
            ->orderByDesc('entry_date')
            ->orderByDesc('id')
            ->limit(200)
            ->get();

        $vehicleRows = $vehicles->map(function (Vehicle $vehicle) use ($fuelSums, $todayAssignments, $vehicleDispatches) {
            $sums = $fuelSums->get($vehicle->id);
            $handedOut = round((float) ($sums->handed_out ?? 0), 2);
            $returned = round((float) ($sums->returned ?? 0), 2);

            return [
                'id' => $vehicle->id,
                'name' => $vehicle->name,
                'plate_number' => $vehicle->plate_number,
                'type' => $vehicle->type,
                'type_label' => Vehicle::labelFor($vehicle->type),
                'capacity_units' => $vehicle->capacity_units,
                'is_active' => $vehicle->is_active,
                'notes' => $vehicle->notes,
                'branch_id' => $vehicle->branch_id,
                'branch_name' => $vehicle->branch?->name,
                'driver_today' => $todayAssignments->firstWhere('vehicle_id', $vehicle->id)?->driver?->name,
                'fuel_out' => $handedOut,
                'fuel_returned' => $returned,
                'fuel_cost' => round($handedOut - $returned, 2),
                'dispatches_30d' => (int) ($vehicleDispatches[$vehicle->id] ?? 0),
            ];
        })->values();

        $driverRows = $drivers->map(function (Driver $driver) use ($todayAssignments, $assignments, $todayString, $driverDispatches) {
            $todayAssignment = $todayAssignments->firstWhere('driver_id', $driver->id);
            $upcoming = $assignments
                ->where('driver_id', $driver->id)
                ->filter(fn (VehicleAssignment $assignment) => $assignment->assignment_date->toDateString() > $todayString)
                ->count();

            return [
                'id' => $driver->id,
                'name' => $driver->name,
                'phone' => $driver->phone,
                'license_number' => $driver->license_number,
                'is_active' => $driver->is_active,
                'notes' => $driver->notes,
                'vehicle_today' => $todayAssignment?->vehicle?->name,
                'upcoming_assignments' => $upcoming,
                'dispatches_30d' => (int) ($driverDispatches[$driver->id] ?? 0),
            ];
        })->values();

        $assignmentRows = $assignments->map(fn (VehicleAssignment $assignment) => [
            'id' => $assignment->id,
            'vehicle_id' => $assignment->vehicle_id,
            'vehicle' => $assignment->vehicle?->name ?? 'Vehicle',
            'plate_number' => $assignment->vehicle?->plate_number,
            'driver_id' => $assignment->driver_id,
            'driver' => $assignment->driver?->name ?? 'Driver',
            'date' => $assignment->assignment_date->toDateString(),
            'is_today' => $assignment->assignment_date->toDateString() === $todayString,
            'notes' => $assignment->notes,
        ])->values();

        $fuelRows = $fuelEntries->map(fn (VehicleFuelEntry $entry) => [
            'id' => $entry->id,
            'vehicle_id' => $entry->vehicle_id,
            'vehicle' => $entry->vehicle?->name ?? 'Vehicle',
            'plate_number' => $entry->vehicle?->plate_number,
            'entry_type' => $entry->entry_type,
            'entry_label' => VehicleFuelEntry::labelFor($entry->entry_type),
            'paid_via' => $entry->paid_via,
            'paid_via_label' => VehicleFuelEntry::paymentMethodLabel($entry->paid_via),
            'receipt_number' => $entry->receipt_number,
            'date' => $entry->entry_date->toDateString(),
            'amount' => round((float) $entry->amount, 2),
            'litres' => $entry->litres === null ? null : round((float) $entry->litres, 2),
            'odometer' => $entry->odometer,
            'notes' => $entry->notes,
            'by' => $entry->user?->name,
        ])->values();

        $fuelCost = round((float) $vehicleRows->sum('fuel_cost'), 2);

        $branchOptions = Branch::query()
            ->when(! $user->isGlobal(), fn ($query) => $query->whereKey($user->branch_id ?? 0))
            ->orderBy('name')
            ->get(['id', 'name', 'code']);

        return Inertia::render('fleet/index', [
            'tab' => $this->resolveTab($request),
            'tabs' => self::TABS,
            'vehicles' => $vehicleRows,
            'drivers' => $driverRows,
            'assignments' => $assignmentRows,
            'fuelEntries' => $fuelRows,
            'branches' => $branchOptions->map(fn (Branch $branch) => [
                'id' => $branch->id,
                'name' => $branch->name,
                'code' => $branch->code,
            ])->values(),
            'vehicleOptions' => $vehicles
                ->where('is_active', true)
                ->map(fn (Vehicle $vehicle) => [
                    'id' => $vehicle->id,
                    'name' => $vehicle->name,
                    'plate_number' => $vehicle->plate_number,
                ])->values(),
            'driverOptions' => $drivers
                ->where('is_active', true)
                ->map(fn (Driver $driver) => [
                    'id' => $driver->id,
                    'name' => $driver->name,
                ])->values(),
            'stats' => [
                'vehicles_total' => $vehicleRows->count(),
                'vehicles_active' => $vehicleRows->where('is_active', true)->count(),
                'drivers_total' => $driverRows->count(),
                'drivers_active' => $driverRows->where('is_active', true)->count(),
                'assignments_today' => $todayAssignments->count(),
                'fuel_cost' => $fuelCost,
            ],
            'can' => [
                'manageFleet' => $user->can('manage-fleet'),
                'logFuel' => $user->can('log-fuel'),
                'companyFleet' => $user->isGlobal(),
            ],
            'fuelTypes' => collect(VehicleFuelEntry::TYPE_LABELS)
                ->map(fn (string $label, string $id) => ['id' => $id, 'name' => $label])
                ->values(),
            'paymentMethods' => collect(VehicleFuelEntry::PAYMENT_METHODS)
                ->map(fn (string $label, string $id) => ['id' => $id, 'name' => $label])
                ->values(),
            'filters' => [
                'tab' => $this->resolveTab($request),
                'fuel_vehicle' => $fuelVehicle > 0 ? $fuelVehicle : null,
                'fuel_type' => in_array($fuelType, VehicleFuelEntry::TYPES, true) ? $fuelType : null,
                'fuel_from' => $fuelFrom,
                'fuel_to' => $fuelTo,
            ],
        ]);
    }

    public function storeVehicle(Request $request)
    {
        $data = $this->validatedVehicle($request);
        $this->assertVehicleBranchAllowed($request, $data['branch_id'] ?? null);

        Vehicle::create([
            'branch_id' => $data['branch_id'] ?? null,
            'name' => trim($data['name']),
            'plate_number' => strtoupper(trim($data['plate_number'])),
            'type' => $data['type'],
            'capacity_units' => $data['capacity_units'] ?? null,
            'is_active' => (bool) ($data['is_active'] ?? true),
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', 'Vehicle added.');
    }

    public function updateVehicle(Request $request, Vehicle $vehicle)
    {
        $this->assertVehicleManageable($request, $vehicle);

        $data = $this->validatedVehicle($request, $vehicle);
        $this->assertVehicleBranchAllowed($request, $data['branch_id'] ?? null);

        $vehicle->update([
            'branch_id' => $data['branch_id'] ?? null,
            'name' => trim($data['name']),
            'plate_number' => strtoupper(trim($data['plate_number'])),
            'type' => $data['type'],
            'capacity_units' => $data['capacity_units'] ?? null,
            'is_active' => (bool) ($data['is_active'] ?? true),
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', 'Vehicle updated.');
    }

    public function destroyVehicle(Request $request, Vehicle $vehicle)
    {
        $this->assertVehicleManageable($request, $vehicle);

        if ($vehicle->assignments()->exists() || $vehicle->fuelEntries()->exists()) {
            return back()->with('error', 'This vehicle has assignment or fuel history. Mark it inactive instead of deleting it.');
        }

        $vehicle->delete();

        return back()->with('success', 'Vehicle deleted.');
    }

    public function storeDriver(Request $request)
    {
        $data = $this->validatedDriver($request);

        Driver::create([
            'name' => trim($data['name']),
            'phone' => $data['phone'] ?? null,
            'license_number' => $data['license_number'] ?? null,
            'is_active' => (bool) ($data['is_active'] ?? true),
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', 'Driver added.');
    }

    public function updateDriver(Request $request, Driver $driver)
    {
        $data = $this->validatedDriver($request);

        $driver->update([
            'name' => trim($data['name']),
            'phone' => $data['phone'] ?? null,
            'license_number' => $data['license_number'] ?? null,
            'is_active' => (bool) ($data['is_active'] ?? true),
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', 'Driver updated.');
    }

    public function destroyDriver(Request $request, Driver $driver)
    {
        if ($driver->assignments()->exists()) {
            return back()->with('error', 'This driver has assignments on record. Mark them inactive instead of deleting.');
        }

        $driver->delete();

        return back()->with('success', 'Driver deleted.');
    }

    public function storeAssignment(Request $request)
    {
        $data = $request->validate([
            'vehicle_id' => ['required', 'integer'],
            'driver_id' => ['required', 'integer'],
            'assignment_date' => ['required', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $vehicle = $this->visibleVehicle($request, (int) $data['vehicle_id']);

        if (! $vehicle->is_active) {
            throw ValidationException::withMessages(['vehicle_id' => 'This vehicle is inactive and cannot be dispatched.']);
        }

        $driver = Driver::query()->find($data['driver_id']);

        if (! $driver) {
            throw ValidationException::withMessages(['driver_id' => 'Pick a driver on the roster.']);
        }

        if (! $driver->is_active) {
            throw ValidationException::withMessages(['driver_id' => 'This driver is inactive.']);
        }

        $date = Carbon::parse($data['assignment_date'])->toDateString();

        $vehicleTaken = VehicleAssignment::query()
            ->where('vehicle_id', $vehicle->id)
            ->whereDate('assignment_date', $date)
            ->exists();

        if ($vehicleTaken) {
            throw ValidationException::withMessages(['assignment_date' => 'This vehicle already has an assignment on that date.']);
        }

        $driverTaken = VehicleAssignment::query()
            ->with('vehicle:id,name')
            ->where('driver_id', $driver->id)
            ->whereDate('assignment_date', $date)
            ->first();

        if ($driverTaken) {
            throw ValidationException::withMessages([
                'driver_id' => 'This driver is already assigned to '.($driverTaken->vehicle?->name ?? 'another vehicle').' on that date.',
            ]);
        }

        VehicleAssignment::create([
            'vehicle_id' => $vehicle->id,
            'driver_id' => $driver->id,
            'assignment_date' => $date,
            'notes' => $data['notes'] ?? null,
        ]);

        return back()->with('success', 'Driver assigned.');
    }

    public function destroyAssignment(Request $request, VehicleAssignment $assignment)
    {
        $this->visibleVehicle($request, (int) $assignment->vehicle_id);

        $assignment->delete();

        return back()->with('success', 'Assignment removed.');
    }

    public function storeFuelEntry(Request $request)
    {
        $data = $request->validate([
            'vehicle_id' => ['required', 'integer'],
            'entry_type' => ['required', Rule::in(VehicleFuelEntry::TYPES)],
            'entry_date' => ['required', 'date'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:99999999'],
            'paid_via' => ['nullable', Rule::in(VehicleFuelEntry::paymentMethodKeys())],
            'receipt_number' => ['nullable', 'string', 'max:60'],
            'litres' => ['nullable', 'numeric', 'min:0.01', 'max:999999'],
            'odometer' => ['nullable', 'integer', 'min:0', 'max:99999999'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $vehicle = $this->visibleVehicle($request, (int) $data['vehicle_id']);

        if (! $vehicle->is_active) {
            throw ValidationException::withMessages(['vehicle_id' => 'This vehicle is inactive; reactivate it before logging fuel.']);
        }

        $date = Carbon::parse($data['entry_date'])->toDateString();

        $assigned = VehicleAssignment::query()
            ->where('vehicle_id', $vehicle->id)
            ->whereDate('assignment_date', $date)
            ->exists();

        if (! $assigned) {
            throw ValidationException::withMessages([
                'entry_date' => 'No driver is assigned to this vehicle on that date. Assign one before logging fuel.',
            ]);
        }

        $isChange = $data['entry_type'] === VehicleFuelEntry::TYPE_CHANGE;

        if (! $isChange && isset($data['odometer'])) {
            $lastReading = VehicleFuelEntry::query()
                ->where('vehicle_id', $vehicle->id)
                ->whereNotNull('odometer')
                ->max('odometer');

            if ($lastReading !== null && (int) $data['odometer'] < (int) $lastReading) {
                throw ValidationException::withMessages([
                    'odometer' => "Odometer cannot be below the last recorded reading ({$lastReading} km).",
                ]);
            }
        }

        $entry = VehicleFuelEntry::create([
            'vehicle_id' => $vehicle->id,
            'user_id' => $request->user()->id,
            'entry_type' => $data['entry_type'],
            'paid_via' => $isChange ? null : ($data['paid_via'] ?? null),
            'entry_date' => $date,
            'amount' => $data['amount'],
            'litres' => $isChange ? null : ($data['litres'] ?? null),
            'odometer' => $isChange ? null : ($data['odometer'] ?? null),
            'receipt_number' => $data['receipt_number'] ?? null,
            'notes' => $data['notes'] ?? null,
        ]);

        ExpenseLedger::syncFuelEntry($entry);

        return back()->with('success', match ($data['entry_type']) {
            VehicleFuelEntry::TYPE_START_AMOUNT => 'Start amount recorded.',
            VehicleFuelEntry::TYPE_TOP_UP => 'Fuel top-up recorded.',
            default => 'Change received recorded.',
        });
    }

    public function destroyFuelEntry(Request $request, VehicleFuelEntry $fuelEntry)
    {
        $this->visibleVehicle($request, (int) $fuelEntry->vehicle_id);

        ExpenseLedger::forget('fuel_entry', (int) $fuelEntry->id);
        $fuelEntry->delete();

        return back()->with('success', 'Fuel entry removed.');
    }

    public function bulkDelete(Request $request)
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(['vehicles', 'drivers', 'assignments', 'fuel'])],
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['integer'],
        ]);

        $user = $request->user();
        $ids = array_values(array_unique($data['ids']));
        $removed = 0;
        $skipped = 0;

        switch ($data['type']) {
            case 'vehicles':
                abort_unless($user->can('manage-fleet'), 403);

                foreach (Vehicle::query()->visibleTo($user)->whereIn('id', $ids)->get() as $vehicle) {
                    $manageable = $user->isGlobal()
                        || ($user->branch_id && (int) $vehicle->branch_id === (int) $user->branch_id);

                    if (! $manageable
                        || $vehicle->assignments()->exists()
                        || $vehicle->fuelEntries()->exists()) {
                        $skipped++;

                        continue;
                    }

                    $vehicle->delete();
                    $removed++;
                }

                break;

            case 'drivers':
                abort_unless($user->can('manage-fleet'), 403);

                foreach (Driver::query()->whereIn('id', $ids)->get() as $driver) {
                    if ($driver->assignments()->exists()) {
                        $skipped++;

                        continue;
                    }

                    $driver->delete();
                    $removed++;
                }

                break;

            case 'assignments':
                abort_unless($user->can('manage-fleet'), 403);

                foreach (VehicleAssignment::query()->whereIn('id', $ids)->get() as $assignment) {
                    try {
                        $this->visibleVehicle($request, (int) $assignment->vehicle_id);
                    } catch (ValidationException) {
                        $skipped++;

                        continue;
                    }

                    $assignment->delete();
                    $removed++;
                }

                break;

            case 'fuel':
                abort_unless($user->can('log-fuel'), 403);

                foreach (VehicleFuelEntry::query()->whereIn('id', $ids)->get() as $entry) {
                    try {
                        $this->visibleVehicle($request, (int) $entry->vehicle_id);
                    } catch (ValidationException) {
                        $skipped++;

                        continue;
                    }

                    ExpenseLedger::forget('fuel_entry', (int) $entry->id);
                    $entry->delete();
                    $removed++;
                }

                break;
        }

        if ($removed === 0) {
            return back()->with('error', 'Nothing was removed. Records with history stay on file — mark them inactive or filter to records you can change.');
        }

        $message = $removed.' record'.($removed === 1 ? '' : 's').' removed.';

        if ($skipped > 0) {
            $message .= ' '.$skipped.' skipped because they have history or belong to another branch.';
        }

        return back()->with('success', $message);
    }

    protected function resolveTab(Request $request): string
    {
        $requested = (string) $request->input('tab', 'vehicles');

        foreach (self::TABS as $tab) {
            if ($tab['id'] === $requested) {
                return $tab['id'];
            }
        }

        return 'vehicles';
    }

    /**
     * @return array<string, mixed>
     */
    protected function validatedVehicle(Request $request, ?Vehicle $vehicle = null): array
    {
        return $request->validate([
            'branch_id' => [
                'nullable',
                'integer',
                Rule::exists('branches', 'id')->whereNull('deleted_at'),
            ],
            'name' => ['required', 'string', 'max:120'],
            'plate_number' => [
                'required',
                'string',
                'max:30',
                Rule::unique('vehicles', 'plate_number')->ignore($vehicle?->id),
            ],
            'type' => ['required', Rule::in(Vehicle::TYPES)],
            'capacity_units' => ['nullable', 'integer', 'min:1', 'max:1000000'],
            'is_active' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    protected function validatedDriver(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
            'license_number' => ['nullable', 'string', 'max:50'],
            'is_active' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
    }

    protected function visibleVehicle(Request $request, int $vehicleId): Vehicle
    {
        $vehicle = Vehicle::query()
            ->visibleTo($request->user())
            ->whereKey($vehicleId)
            ->first();

        if (! $vehicle) {
            throw ValidationException::withMessages(['vehicle_id' => 'Pick a vehicle you can dispatch.']);
        }

        return $vehicle;
    }

    protected function assertVehicleManageable(Request $request, Vehicle $vehicle): void
    {
        $user = $request->user();

        abort_unless(
            $user->isGlobal() || ($user->branch_id && (int) $vehicle->branch_id === (int) $user->branch_id),
            403,
            'Only the company fleet managers can change this vehicle.',
        );
    }

    protected function assertVehicleBranchAllowed(Request $request, ?int $branchId): void
    {
        $user = $request->user();

        if ($user->isGlobal()) {
            return;
        }

        if (! $user->branch_id || (int) $branchId !== (int) $user->branch_id) {
            throw ValidationException::withMessages([
                'branch_id' => 'You can only add vehicles to your own branch.',
            ]);
        }
    }
}
