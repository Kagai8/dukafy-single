<?php

namespace Tests\Feature\Qa;

use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: operating expenses — category management, filtering and the permission
 * gates around the money-leaving-the-business register.
 */
class ExpenseTest extends QaTestCase
{
    protected function category(string $slug = 'fuel-transport'): ExpenseCategory
    {
        return ExpenseCategory::where('slug', $slug)->firstOrFail();
    }

    protected function expense(array $attributes = []): Expense
    {
        return Expense::create(array_merge([
            'expense_category_id' => $this->category()->id,
            'expense_date' => now()->toDateString(),
            'payee' => 'QA Fuel Station',
            'payment_method' => 'cash',
            'amount' => 500,
            'notes' => 'QA run',
        ], $attributes));
    }

    protected function expenseUser(array $permissions = ['access-expenses']): User
    {
        $user = User::create([
            'name' => 'QA Accountant',
            'email' => 'qa.expenses.'.uniqid().'@example.test',
            'password' => Hash::make('password'),
        ]);

        $user->givePermissionTo($permissions);

        return $user->fresh();
    }

    public function test_expense_register_lists_spend_with_month_stats(): void
    {
        $this->actingAs($this->admin);

        $this->expense(['payee' => 'QA Fuel Station', 'amount' => 500]);
        $this->expense([
            'expense_category_id' => $this->category('rent-premises')->id,
            'payee' => 'QA Landlord',
            'payment_method' => 'bank_transfer',
            'payment_reference' => 'BANK-QA-1',
            'amount' => 1500,
        ]);

        $this->get('/expenses')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('expenses/index')
                ->where('counts.total', 2)
                ->where('counts.filtered', 2)
                ->where('expenses.data.0.payee', 'QA Landlord')
                ->where('expenses.data.0.category.name', 'Rent & Premises')
                ->where('expenses.data.0.payment_method', 'bank_transfer')
                ->where('expenses.data.1.payee', 'QA Fuel Station')
                ->where('stats.this_month', fn ($value) => (float) $value === 2000.0)
                ->where('stats.today', fn ($value) => (float) $value === 2000.0)
                ->where('stats.this_month_entries', 2)
                ->where('stats.top_category.name', 'Rent & Premises')
                ->where('can.manage', true)
                ->where('methods', Expense::METHODS)
            );
    }

    public function test_expense_can_be_filtered_by_search_category_and_dates(): void
    {
        $this->actingAs($this->admin);

        $fuel = $this->expense(['payee' => 'Shell Nakuru', 'amount' => 300]);
        $this->expense([
            'expense_category_id' => $this->category('utilities')->id,
            'payee' => 'Power Company',
            'amount' => 900,
            'expense_date' => now()->subDays(10)->toDateString(),
        ]);

        $this->get('/expenses?search=Shell')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('counts.filtered', 1)
                ->where('expenses.data.0.reference', $fuel->reference)
            );

        $this->get('/expenses?category='.$this->category('utilities')->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('counts.filtered', 1)
                ->where('expenses.data.0.payee', 'Power Company')
            );

        $this->get('/expenses?dateFrom='.now()->toDateString().'&dateTo='.now()->toDateString())
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('counts.filtered', 1)
                ->where('expenses.data.0.payee', 'Shell Nakuru')
            );

        $this->get('/expenses?dateFrom=not-a-date')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('counts.filtered', 2));
    }

    public function test_expense_store_validates_and_generates_a_reference(): void
    {
        $this->actingAs($this->admin);

        $this->post('/expenses', [
            'expense_category_id' => $this->category()->id,
            'expense_date' => now()->toDateString(),
            'payee' => 'QA Diesel',
            'payment_method' => 'mpesa',
            'payment_reference' => 'QA-MPESA-1',
            'amount' => 750.5,
            'notes' => 'Generator diesel',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $expense = Expense::latest('id')->firstOrFail();

        $this->assertMatchesRegularExpression('/^EXP-\d{6}-[A-Z0-9]{5}$/', $expense->reference);
        $this->assertSame($this->admin->id, $expense->user_id);
        $this->assertSame('750.50', $expense->amount);
        $this->assertSame('mpesa', $expense->payment_method);

        $this->post('/expenses', [
            'expense_category_id' => $this->category()->id,
            'expense_date' => now()->addDay()->toDateString(),
            'payment_method' => 'bitcoin',
            'amount' => 0,
        ])->assertSessionHasErrors(['expense_date', 'payment_method', 'amount']);
    }

    public function test_delete_soft_removes_an_expense(): void
    {
        $this->actingAs($this->admin);

        $expense = $this->expense();

        $this->delete('/expenses/'.$expense->id)
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertSoftDeleted('expenses', ['id' => $expense->id]);
        $this->assertDatabaseHas('expenses', ['id' => $expense->id]);
    }

    public function test_bulk_delete_removes_manual_expenses_and_skips_auto_ones(): void
    {
        $this->actingAs($this->admin);

        $manualA = $this->expense(['payee' => 'Bulk A']);
        $manualB = $this->expense(['payee' => 'Bulk B']);
        $auto = $this->expense([
            'payee' => 'Auto Fuel',
            'source_type' => 'fuel_entry',
            'source_id' => 1,
        ]);

        $this->post('/expenses/bulk-delete', [
            'ids' => [$manualA->id, $auto->id],
        ])
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertSoftDeleted('expenses', ['id' => $manualA->id]);
        $this->assertDatabaseHas('expenses', [
            'id' => $auto->id,
            'deleted_at' => null,
        ]);
        $this->assertDatabaseHas('expenses', [
            'id' => $manualB->id,
            'deleted_at' => null,
        ]);

        // Nothing removable left in the selection reports an error.
        $this->post('/expenses/bulk-delete', ['ids' => [$auto->id]])
            ->assertRedirect()
            ->assertSessionHas('error');

        $this->assertDatabaseHas('expenses', [
            'id' => $auto->id,
            'deleted_at' => null,
        ]);
    }

    public function test_bulk_delete_requires_management(): void
    {
        $accountant = $this->expenseUser(['access-expenses', 'manage-expenses']);
        $viewer = $this->expenseUser(['access-expenses']);

        $own = $this->expense(['payee' => 'Selected Expense']);
        $untouched = $this->expense(['payee' => 'Left Alone']);

        $this->actingAs($viewer)
            ->post('/expenses/bulk-delete', ['ids' => [$own->id]])
            ->assertForbidden();

        $this->actingAs($accountant)
            ->post('/expenses/bulk-delete', ['ids' => [$own->id]])
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertSoftDeleted('expenses', ['id' => $own->id]);
        $this->assertDatabaseHas('expenses', [
            'id' => $untouched->id,
            'deleted_at' => null,
        ]);
    }

    public function test_categories_can_be_created_updated_and_deactivated(): void
    {
        $this->actingAs($this->admin);

        $this->post('/expenses/categories', [
            'name' => 'QA Security',
            'description' => 'Guards and alarms',
            'is_active' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('expense_categories', [
            'name' => 'QA Security',
            'slug' => 'qa-security',
            'is_active' => true,
        ]);

        $category = ExpenseCategory::where('slug', 'qa-security')->firstOrFail();

        $this->put('/expenses/categories/'.$category->id, [
            'name' => 'QA Security Services',
            'description' => 'Guards, alarms and response',
            'is_active' => false,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('expense_categories', [
            'id' => $category->id,
            'name' => 'QA Security Services',
            'is_active' => false,
        ]);

        $existing = $this->expense(['expense_category_id' => $category->id]);

        $this->post('/expenses', [
            'expense_category_id' => $category->id,
            'expense_date' => now()->toDateString(),
            'payment_method' => 'cash',
            'amount' => 250,
        ])->assertSessionHasErrors('expense_category_id');

        // An existing expense may keep its now-inactive category when edited.
        $this->put('/expenses/'.$existing->id, [
            'expense_category_id' => $category->id,
            'expense_date' => now()->toDateString(),
            'payment_method' => 'cash',
            'amount' => 275,
        ])->assertRedirect()->assertSessionHasNoErrors();

        // Names must stay unique even when the category is being edited.
        $this->put('/expenses/categories/'.$category->id, [
            'name' => 'Rent & Premises',
            'is_active' => true,
        ])->assertSessionHasErrors('name');
    }

    public function test_used_category_is_protected_from_deletion_but_unused_categories_are_removed(): void
    {
        $this->actingAs($this->admin);

        $used = $this->category();
        $this->expense();

        $this->delete('/expenses/categories/'.$used->id)
            ->assertRedirect()
            ->assertSessionHas('error');

        $this->assertDatabaseHas('expense_categories', ['id' => $used->id]);

        $unused = ExpenseCategory::create([
            'name' => 'QA Unused',
            'slug' => 'qa-unused',
            'is_active' => true,
        ]);

        $this->delete('/expenses/categories/'.$unused->id)
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('expense_categories', ['id' => $unused->id]);
    }

    public function test_access_and_management_permissions_are_enforced(): void
    {
        $viewer = $this->expenseUser(['access-expenses']);

        $this->actingAs($viewer)
            ->get('/expenses')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('can.manage', false));

        $payload = [
            'expense_category_id' => $this->category()->id,
            'expense_date' => now()->toDateString(),
            'payment_method' => 'cash',
            'amount' => 100,
        ];

        $this->actingAs($viewer)->post('/expenses', $payload)->assertForbidden();
        $this->actingAs($viewer)
            ->post('/expenses/categories', ['name' => 'QA Viewer Category'])
            ->assertForbidden();

        $this->actingAs($this->expenseUser(['manage-expenses']))
            ->get('/expenses')
            ->assertForbidden();
    }
}
