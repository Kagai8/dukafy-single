<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\CompanySetting;
use App\Models\Role;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: Phase 14a — the company-level warehousing module switch.
 */
class CompanyModulesTest extends QaTestCase
{
    protected function grantPack(): void
    {
        $this->warehouse->update([
            'warehouse_pack' => Branch::WAREHOUSE_PACK_STANDARD,
            'warehouse_features' => Branch::warehousePackFeatures(Branch::WAREHOUSE_PACK_STANDARD),
        ]);
    }

    public function test_warehousing_is_on_by_default_when_no_profile_exists(): void
    {
        $this->assertTrue(CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING));

        $this->grantPack();

        $this->actingAs($this->admin)
            ->get('/branches')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehousing.enabled', true)
                ->where('warehousing.entitled', true)
            );
    }

    public function test_switching_warehousing_off_closes_the_board_and_keeps_branch_data(): void
    {
        $this->grantPack();

        $this->actingAs($this->admin)
            ->post('/company-settings/modules', [
                'module' => CompanySetting::MODULE_WAREHOUSING,
                'enabled' => false,
            ])
            ->assertRedirect();

        $this->assertFalse(CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING));
        $this->assertSame(
            Branch::WAREHOUSE_PACK_STANDARD,
            $this->warehouse->fresh()->warehouse_pack,
            'Branch pack settings must survive a module switch.'
        );

        $this->actingAs($this->admin)->get('/warehousing')->assertForbidden();

        $this->actingAs($this->admin)
            ->get('/branches')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehousing.enabled', false)
                ->where('warehousing.entitled', false)
            );

        $this->actingAs($this->admin)
            ->get('/users')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('warehouseAvailable', false)
            );

        $this->actingAs($this->admin)
            ->get('/company-settings')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('modules.warehousing', false)
            );

        $this->actingAs($this->admin)
            ->post('/company-settings/modules', [
                'module' => CompanySetting::MODULE_WAREHOUSING,
                'enabled' => true,
            ])
            ->assertRedirect();

        $this->actingAs($this->admin)->get('/warehousing')->assertOk();
    }

    public function test_toggling_a_module_requires_company_settings_access(): void
    {
        $role = Role::firstOrCreate(
            ['name' => 'qa-no-settings', 'guard_name' => 'web'],
            ['label' => 'QA No Settings', 'is_active' => true],
        );

        $user = User::create([
            'name' => 'QA Limited Clerk',
            'email' => 'qa.limited.clerk@example.test',
            'password' => 'password-123',
            'branch_id' => $this->branch->id,
        ]);
        $user->assignRole($role);

        $this->actingAs($user)
            ->post('/company-settings/modules', [
                'module' => CompanySetting::MODULE_WAREHOUSING,
                'enabled' => false,
            ])
            ->assertForbidden();

        $this->assertTrue(CompanySetting::moduleOn(CompanySetting::MODULE_WAREHOUSING));
    }

    public function test_unknown_modules_are_rejected(): void
    {
        $this->actingAs($this->admin)
            ->post('/company-settings/modules', [
                'module' => 'payroll',
                'enabled' => false,
            ])
            ->assertSessionHasErrors('module');
    }
}
