<?php

namespace Tests\Feature\Qa;

use App\Models\Driver;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\PurchaseOrder;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\VehicleAssignment;
use App\Models\VehicleFuelEntry;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: system spend auto-joins the expense register. Fuel entries and
 * purchase-order delivery charges post linked rows that follow their source
 * and cannot be edited or deleted from the register.
 */
class AutoExpenseTest extends QaTestCase
{
    protected function vehicle(): Vehicle
    {
        return Vehicle::create([
            'name' => 'QA Truck',
            'plate_number' => 'KDA '.uniqid(),
            'type' => Vehicle::TYPE_TRUCK,
            'is_active' => true,
        ]);
    }

    protected function assign(Vehicle $vehicle, ?string $date = null): VehicleAssignment
    {
        $driver = Driver::create([
            'name' => 'QA Fleet Driver '.uniqid(),
            'phone' => '0712345678',
            'is_active' => true,
        ]);

        return VehicleAssignment::create([
            'vehicle_id' => $vehicle->id,
            'driver_id' => $driver->id,
            'assignment_date' => $date ?? now()->toDateString(),
        ]);
    }

    protected function logFuel(Vehicle $vehicle, string $type, float $amount, array $extra = []): VehicleFuelEntry
    {
        $this->actingAs($this->admin)
            ->post('/fleet/fuel', array_merge([
                'vehicle_id' => $vehicle->id,
                'entry_type' => $type,
                'entry_date' => now()->toDateString(),
                'amount' => $amount,
            ], $extra))
            ->assertSessionHasNoErrors();

        return VehicleFuelEntry::query()->latest('id')->firstOrFail();
    }

    protected function orderedPo(int $qty = 10, float $cost = 60): PurchaseOrder
    {
        $this->actingAs($this->admin)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'order_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => $qty, 'cost' => $cost],
            ],
        ])->assertRedirect();

        $po = PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->actingAs($this->admin)->post(route('purchase-orders.mark-ordered', $po))->assertRedirect();

        return $po->fresh();
    }

    protected function linkedExpense(string $type, int $sourceId): ?Expense
    {
        return Expense::withoutGlobalScopes()
            ->withTrashed()
            ->where('source_type', $type)
            ->where('source_id', $sourceId)
            ->first();
    }

    public function test_a_fuel_top_up_posts_a_linked_expense(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);

        $entry = $this->logFuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 1500, [
            'paid_via' => 'mpesa',
            'receipt_number' => 'MPS-7781',
            'litres' => 12.5,
        ]);

        $expense = $this->linkedExpense('fuel_entry', $entry->id);

        $this->assertNotNull($expense, 'Fuel top-ups must land in the expense register.');
        $this->assertEquals(1500, (float) $expense->amount);
        $this->assertSame('mpesa', $expense->payment_method);
        $this->assertSame('MPS-7781', $expense->payment_reference);
        $this->assertSame($vehicle->plate_number, substr($expense->payee, -strlen($vehicle->plate_number)));
        $this->assertSame(now()->toDateString(), $expense->expense_date->toDateString());
        $this->assertSame('fuel-transport', ExpenseCategory::whereKey($expense->expense_category_id)->value('slug'));
        $this->assertTrue($expense->isAuto());
        $this->assertSame('Fleet fuel log', $expense->sourceLabel());
    }

    public function test_change_received_posts_a_negative_expense(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);

        $start = $this->logFuel($vehicle, VehicleFuelEntry::TYPE_START_AMOUNT, 5000, ['paid_via' => 'cash']);
        $change = $this->logFuel($vehicle, VehicleFuelEntry::TYPE_CHANGE, 500);

        $this->assertEquals(5000, (float) $this->linkedExpense('fuel_entry', $start->id)->amount);
        $this->assertEquals(-500, (float) $this->linkedExpense('fuel_entry', $change->id)->amount);
    }

    public function test_a_dispatcher_can_log_fuel_for_any_vehicle_in_the_fleet(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);

        $dispatcher = User::create([
            'name' => 'QA Fuel Dispatcher',
            'email' => 'qa.fuel.dispatcher@example.test',
            'password' => Hash::make('password'),
        ]);
        $dispatcher->givePermissionTo(['access-fleet', 'log-fuel']);

        $this->actingAs($dispatcher->fresh())
            ->post('/fleet/fuel', [
                'vehicle_id' => $vehicle->id,
                'entry_type' => VehicleFuelEntry::TYPE_TOP_UP,
                'entry_date' => now()->toDateString(),
                'amount' => 1200,
                'paid_via' => 'cash',
            ])
            ->assertSessionHasNoErrors();

        $entry = VehicleFuelEntry::query()->latest('id')->firstOrFail();
        $expense = $this->linkedExpense('fuel_entry', $entry->id);

        $this->assertNotNull($expense);
    }

    public function test_deleting_a_fuel_entry_removes_its_expense(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);

        $entry = $this->logFuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 900, ['paid_via' => 'cash']);

        $this->actingAs($this->admin)
            ->delete(route('fleet.fuel.destroy', $entry))
            ->assertRedirect();

        $this->assertSoftDeleted('expenses', [
            'source_type' => 'fuel_entry',
            'source_id' => $entry->id,
        ]);
    }

    public function test_a_received_purchase_order_posts_its_delivery_cost(): void
    {
        $po = $this->orderedPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po), [
                'delivery_cost' => 750,
                'delivery_cost_paid' => true,
            ])
            ->assertRedirect();

        $expense = $this->linkedExpense('purchase_order', $po->id);

        $this->assertNotNull($expense);
        $this->assertEquals(750, (float) $expense->amount);
        $this->assertSame($po->po_number, $expense->payment_reference);
        $this->assertSame($this->supplier->name, $expense->payee);
        $this->assertStringContainsString('paid', $expense->notes);
    }

    public function test_updating_and_clearing_a_delivery_cost_follows_into_the_register(): void
    {
        $po = $this->orderedPo();
        $this->actingAs($this->admin)->post(route('purchase-orders.receive', $po), [])->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.delivery-cost.update', $po->fresh()), [
                'delivery_cost' => 900,
                'delivery_cost_paid' => false,
            ])
            ->assertRedirect();

        $this->assertEquals(900, (float) $this->linkedExpense('purchase_order', $po->id)->amount);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.delivery-cost.update', $po->fresh()), ['delivery_cost' => null])
            ->assertRedirect();

        $this->assertSoftDeleted('expenses', [
            'source_type' => 'purchase_order',
            'source_id' => $po->id,
        ]);
    }

    public function test_auto_expenses_are_read_only_in_the_register(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);
        $entry = $this->logFuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 700, ['paid_via' => 'cash']);
        $expense = $this->linkedExpense('fuel_entry', $entry->id);

        $this->actingAs($this->admin)
            ->put(route('expenses.update', $expense), [
                'expense_category_id' => $expense->expense_category_id,
                'expense_date' => now()->toDateString(),
                'payment_method' => 'cash',
                'amount' => 1,
            ])
            ->assertSessionHasErrors('expense');

        $this->actingAs($this->admin)
            ->delete(route('expenses.destroy', $expense))
            ->assertSessionHasErrors('expense');

        $this->assertNotSoftDeleted('expenses', ['id' => $expense->id]);
        $this->assertEquals(700, (float) $expense->fresh()->amount);
    }

    public function test_the_register_exposes_the_auto_flag_and_source_label(): void
    {
        $vehicle = $this->vehicle();
        $this->assign($vehicle);
        $this->logFuel($vehicle, VehicleFuelEntry::TYPE_TOP_UP, 400, ['paid_via' => 'cash']);

        $this->actingAs($this->admin)
            ->get('/expenses')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('expenses/index')
                ->where('expenses.data.0.is_auto', true)
                ->where('expenses.data.0.source_label', 'Fleet fuel log')
            );
    }
}
