<?php

namespace Tests\Feature\Qa;

use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Spatie\Permission\PermissionRegistrar;

/**
 * QA: registration is closed, deactivated accounts lose access immediately,
 * 2FA internals never serialise, and branch managers cannot escalate past
 * the users/roles they are allowed to hand out.
 */
class AuthHardeningTest extends QaTestCase
{
    private function makeUser(string $email, ?int $branchId = null, bool $active = true): User
    {
        return User::factory()->create([
            'name' => Str::title(Str::before($email, '@')),
            'email' => $email,
            'branch_id' => $branchId,
            'is_active' => $active,
        ]);
    }

    private function makeManagerRole(): Role
    {
        $role = Role::create([
            'label' => 'QA Manager',
            'name' => 'qa-manager',
            'guard_name' => 'web',
            'is_active' => true,
            'all_branch_access' => false,
        ]);

        $role->syncPermissions(['access-users', 'access-roles']);
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        return $role;
    }

    private function manager(): User
    {
        $manager = $this->makeUser('manager@example.test', $this->branch->id);
        $manager->assignRole($this->makeManagerRole());
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        return $manager->fresh();
    }

    public function test_registration_routes_are_gone(): void
    {
        $this->get('/register')->assertNotFound();
        $this->post('/register', [
            'name' => 'Intruder',
            'email' => 'intruder@example.test',
            'password' => 'password',
            'password_confirmation' => 'password',
        ])->assertNotFound();

        $this->assertDatabaseMissing('users', ['email' => 'intruder@example.test']);
    }

    public function test_deactivated_account_cannot_log_in(): void
    {
        $this->makeUser('inactive@example.test', $this->branch->id, active: false);

        $this->post('/login', [
            'email' => 'inactive@example.test',
            'password' => 'password',
        ])->assertSessionHasErrors('email');

        $this->assertGuest();
    }

    public function test_deactivated_session_is_dropped_on_the_next_request(): void
    {
        $user = $this->makeUser('deactivated-later@example.test', $this->branch->id);

        $this->actingAs($user)->get('/dashboard')->assertOk();

        $user->forceFill(['is_active' => false])->save();

        $this->actingAs($user->fresh())->get('/dashboard')->assertRedirect(route('login'));
        $this->assertGuest();
    }

    public function test_two_factor_columns_never_serialise(): void
    {
        $this->admin->forceFill([
            'two_factor_secret' => encrypt('secret-value'),
            'two_factor_recovery_codes' => encrypt(json_encode(['code-1'])),
        ])->save();

        $payload = $this->admin->fresh()->toArray();

        $this->assertArrayNotHasKey('two_factor_secret', $payload);
        $this->assertArrayNotHasKey('two_factor_recovery_codes', $payload);
    }

    public function test_branch_manager_only_lists_their_own_branch_and_assignable_roles(): void
    {
        $manager = $this->manager();
        $staff = $this->makeUser('branch-staff@example.test', $this->branch->id);

        $this->actingAs($manager)
            ->get(route('users.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('users/index')
                ->where('users.data', fn ($rows) => collect($rows)->pluck('email')->sort()->values()->all()
                    === collect([$manager->email, $staff->email])->sort()->values()->all())
                ->where('lookupData.branches', fn ($branches) => count($branches) === 1
                    && (int) $branches[0]['id'] === $this->branch->id)
                ->where('lookupData.roles', fn ($roles) => ! collect($roles)->contains('name', 'super-administrator'))
                ->where('stats.total', 2)
            );
    }

    public function test_branch_manager_cannot_create_a_super_administrator(): void
    {
        $manager = $this->manager();
        $superRole = Role::where('name', 'super-administrator')->firstOrFail();

        $this->actingAs($manager)->post(route('users.store'), [
            'name' => 'Escalated Admin',
            'email' => 'escalated@example.test',
            'password' => 'password',
            'password_confirmation' => 'password',
            'role_id' => $superRole->id,
            'branch_id' => $this->warehouse->id,
        ])->assertForbidden();

        $this->assertDatabaseMissing('users', ['email' => 'escalated@example.test']);
    }

    public function test_branch_manager_cannot_manage_users_outside_their_branch(): void
    {
        $manager = $this->manager();
        $outsider = $this->makeUser('warehouse-staff@example.test', $this->warehouse->id);

        $payload = [
            'name' => $outsider->name,
            'email' => $outsider->email,
            'role_id' => $manager->roles->first()->id,
            'branch_id' => $this->warehouse->id,
        ];

        $this->actingAs($manager)->put(route('users.update', $outsider), $payload)->assertForbidden();
        $this->actingAs($manager)->delete(route('users.destroy', $outsider))->assertForbidden();
        $this->actingAs($manager)->get(route('users.export.pdf.single', $outsider))->assertForbidden();
    }

    public function test_branch_manager_cannot_manage_a_super_administrator(): void
    {
        $manager = $this->manager();

        $this->actingAs($manager)->put(route('users.update', $this->admin), [
            'name' => $this->admin->name,
            'email' => $this->admin->email,
            'role_id' => $manager->roles->first()->id,
            'branch_id' => $this->branch->id,
        ])->assertForbidden();

        $this->actingAs($manager)->delete(route('users.destroy', $this->admin))->assertForbidden();
    }

    public function test_roles_can_only_be_managed_by_a_super_administrator(): void
    {
        $manager = $this->manager();
        $ownRole = $manager->roles->first();

        $this->actingAs($manager)->post(route('roles.store'), [
            'label' => 'Sneaky Role',
            'is_active' => true,
        ])->assertForbidden();

        $this->actingAs($manager)->put(route('roles.update', $ownRole), [
            'label' => 'Renamed',
            'is_active' => true,
        ])->assertForbidden();

        $this->actingAs($manager)->delete(route('roles.destroy', $ownRole))->assertForbidden();
        $this->actingAs($manager)->post(route('roles.bulk-delete'), ['ids' => [$ownRole->id]])->assertForbidden();

        $this->assertDatabaseMissing('roles', ['label' => 'Sneaky Role']);
        $this->assertDatabaseHas('roles', ['id' => $ownRole->id, 'label' => 'QA Manager']);
    }

    public function test_super_administrator_role_cannot_be_deleted(): void
    {
        $superRole = Role::where('name', 'super-administrator')->firstOrFail();

        $this->actingAs($this->admin)
            ->delete(route('roles.destroy', $superRole))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('roles.bulk-delete'), ['ids' => [$superRole->id]])
            ->assertRedirect();

        $this->assertDatabaseHas('roles', ['id' => $superRole->id, 'name' => 'super-administrator']);
    }

    public function test_administrator_password_reset_revokes_other_sessions(): void
    {
        $role = $this->makeManagerRole();
        $staff = $this->makeUser('session-staff@example.test', $this->branch->id);
        $staff->assignRole($role);

        DB::table('sessions')->insert([
            'id' => 'other-device-session',
            'user_id' => $staff->id,
            'ip_address' => '127.0.0.1',
            'user_agent' => 'QA',
            'payload' => base64_encode(serialize([])),
            'last_activity' => time(),
        ]);

        $this->actingAs($this->admin)->put(route('users.update', $staff), [
            'name' => $staff->name,
            'email' => $staff->email,
            'password' => 'brand-new-password',
            'password_confirmation' => 'brand-new-password',
            'role_id' => $role->id,
            'branch_id' => $this->branch->id,
        ])->assertRedirect();

        $this->assertDatabaseMissing('sessions', ['id' => 'other-device-session']);
    }
}
