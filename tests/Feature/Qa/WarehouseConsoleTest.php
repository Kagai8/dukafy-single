<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\Role;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Phase 11.14 — the "Works in Warehousing" checkbox on the user form.
 */
class WarehouseConsoleTest extends QaTestCase
{
    protected function clerkRole(): Role
    {
        return Role::firstOrCreate(
            ['name' => 'qa-clerk', 'guard_name' => 'web'],
            ['label' => 'QA Clerk', 'is_active' => true],
        );
    }

    public function test_the_form_only_offers_the_checkbox_when_a_warehouse_branch_exists(): void
    {
        $this->actingAs($this->admin)
            ->get('/users')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehouseAvailable', false)
            );

        $this->warehouse->update([
            'warehouse_pack' => Branch::WAREHOUSE_PACK_STANDARD,
            'warehouse_features' => Branch::warehousePackFeatures(Branch::WAREHOUSE_PACK_STANDARD),
        ]);

        $this->actingAs($this->admin)
            ->get('/users')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehouseAvailable', true)
            );
    }

    public function test_super_administrators_are_created_with_the_flag_forced_on(): void
    {
        $role = Role::firstWhere('name', 'super-administrator');

        $this->actingAs($this->admin)->post('/users', [
            'name' => 'QA Console Admin',
            'email' => 'qa.console.admin@example.test',
            'password' => 'password-123',
            'password_confirmation' => 'password-123',
            'role_id' => $role->id,
            'branch_id' => $this->warehouse->id,
            'warehouse_console' => false,
        ])->assertRedirect('/users');

        $this->assertTrue(
            User::where('email', 'qa.console.admin@example.test')->firstOrFail()->warehouse_console
        );
    }

    public function test_other_roles_keep_the_submitted_value(): void
    {
        $role = $this->clerkRole();

        $this->actingAs($this->admin)->post('/users', [
            'name' => 'QA Legacy Clerk',
            'email' => 'qa.legacy.clerk@example.test',
            'password' => 'password-123',
            'password_confirmation' => 'password-123',
            'role_id' => $role->id,
            'branch_id' => $this->warehouse->id,
            'warehouse_console' => false,
        ])->assertRedirect('/users');

        $this->actingAs($this->admin)->post('/users', [
            'name' => 'QA Console Clerk',
            'email' => 'qa.console.clerk@example.test',
            'password' => 'password-123',
            'password_confirmation' => 'password-123',
            'role_id' => $role->id,
            'branch_id' => $this->warehouse->id,
            'warehouse_console' => true,
        ])->assertRedirect('/users');

        $this->assertFalse(
            User::where('email', 'qa.legacy.clerk@example.test')->firstOrFail()->warehouse_console
        );
        $this->assertTrue(
            User::where('email', 'qa.console.clerk@example.test')->firstOrFail()->warehouse_console
        );
    }

    public function test_ticking_the_box_on_a_branch_without_warehousing_warns(): void
    {
        $role = $this->clerkRole();

        $this->actingAs($this->admin)->post('/users', [
            'name' => 'QA Stranded Clerk',
            'email' => 'qa.stranded.clerk@example.test',
            'password' => 'password-123',
            'password_confirmation' => 'password-123',
            'role_id' => $role->id,
            'branch_id' => $this->branch->id,
            'warehouse_console' => true,
        ])->assertSessionHas('warning');
    }

    public function test_promoting_a_user_to_super_administrator_forces_the_flag_on(): void
    {
        $user = User::create([
            'name' => 'QA Promote Me',
            'email' => 'qa.promote.me@example.test',
            'password' => 'password-123',
            'branch_id' => $this->branch->id,
            'warehouse_console' => false,
        ]);

        $this->actingAs($this->admin)->put("/users/{$user->id}", [
            'name' => $user->name,
            'email' => $user->email,
            'role_id' => Role::firstWhere('name', 'super-administrator')->id,
            'branch_id' => $user->branch_id,
            'warehouse_console' => false,
        ])->assertRedirect();

        $this->assertTrue($user->fresh()->warehouse_console);
    }
}
