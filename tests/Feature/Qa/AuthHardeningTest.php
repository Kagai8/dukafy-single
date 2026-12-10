<?php

namespace Tests\Feature\Qa;

use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\PermissionRegistrar;

/**
 * QA: registration is closed, deactivated accounts lose access immediately,
 * 2FA internals never serialise, and managers cannot escalate past the
 * users/roles they are allowed to hand out.
 */
class AuthHardeningTest extends QaTestCase
{
    private function makeUser(string $email, bool $active = true): User
    {
        $user = User::factory()->create([
            'name' => Str::title(Str::before($email, '@')),
            'email' => $email,
        ]);

        // is_active is not mass assignable, so a deactivated fixture is forced.
        $user->forceFill(['is_active' => $active])->save();

        return $user->fresh();
    }

    private function makeManagerRole(): Role
    {
        $role = Role::create([
            'label' => 'QA Manager',
            'name' => 'qa-manager',
            'guard_name' => 'web',
            'is_active' => true,
            'full_store_access' => false,
        ]);

        $role->syncPermissions(['access-users', 'access-roles']);
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        return $role;
    }

    private function manager(): User
    {
        $manager = $this->makeUser('manager@example.test');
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
        $this->makeUser('inactive@example.test', active: false);

        $this->post('/login', [
            'email' => 'inactive@example.test',
            'password' => 'password',
        ])->assertSessionHasErrors('email');

        $this->assertGuest();
    }

    public function test_deactivated_session_is_dropped_on_the_next_request(): void
    {
        $user = $this->makeUser('deactivated-later@example.test');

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

    public function test_manager_cannot_create_a_super_administrator(): void
    {
        $manager = $this->manager();
        $superRole = Role::where('name', 'super-administrator')->firstOrFail();

        $this->actingAs($manager)->post(route('users.store'), [
            'name' => 'Escalated Admin',
            'email' => 'escalated@example.test',
            'password' => 'password',
            'password_confirmation' => 'password',
            'role_id' => $superRole->id,
        ])->assertForbidden();

        $this->assertDatabaseMissing('users', ['email' => 'escalated@example.test']);
    }

    public function test_manager_cannot_manage_a_super_administrator(): void
    {
        $manager = $this->manager();

        $this->actingAs($manager)->put(route('users.update', $this->admin), [
            'name' => $this->admin->name,
            'email' => $this->admin->email,
            'role_id' => $manager->roles->first()->id,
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
        $staff = $this->makeUser('session-staff@example.test');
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
        ])->assertRedirect();

        $this->assertDatabaseMissing('sessions', ['id' => 'other-device-session']);
    }
}
