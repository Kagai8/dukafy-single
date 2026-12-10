<?php

namespace Tests\Feature\Qa;

use App\Models\CompanySetting;

class CompanyProfilesTest extends QaTestCase
{
    public function test_the_last_company_profile_cannot_be_deleted(): void
    {
        $profile = CompanySetting::query()->firstOrFail();

        $response = $this->actingAs($this->admin)
            ->delete(route('company-settings.destroy', $profile))
            ->assertRedirect();

        $response->assertSessionHas('error', 'At least one company profile must remain.');
        $this->assertDatabaseHas('company_settings', ['id' => $profile->id]);
    }

    public function test_an_extra_profile_can_be_deleted_when_a_default_remains(): void
    {
        $default = CompanySetting::query()->where('is_default', true)->firstOrFail();
        $extra = CompanySetting::create([
            'name' => 'QA Extra Profile',
            'email' => 'qa.profile@example.test',
            'is_default' => false,
        ]);

        $response = $this->actingAs($this->admin)
            ->delete(route('company-settings.destroy', $extra))
            ->assertRedirect();

        $response->assertSessionHas('success', 'Profile deleted.');
        $this->assertDatabaseMissing('company_settings', ['id' => $extra->id]);
        $this->assertDatabaseHas('company_settings', ['id' => $default->id]);
    }
}
