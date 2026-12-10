<?php

namespace Tests\Feature\Qa;

use App\Models\BranchDrawerSetting;
use App\Models\BranchPaymentSetting;
use App\Support\DrawerTicket;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the ECR path signs one short-lived charge for the local bridge, only
 * when the branch chose the bridge provider, and the amount travels in cents.
 */
class EcrTerminalTest extends QaTestCase
{
    private function cardSetting(array $overrides = []): BranchPaymentSetting
    {
        return BranchPaymentSetting::create(array_merge([
            'branch_id' => $this->admin->branch_id,
            'method' => 'card',
            'provider' => 'ecr',
            'environment' => 'sandbox',
            'config' => [
                'bridge_url' => 'http://127.0.0.1:17890',
                'bank_name' => 'Equity',
                'terminal_id' => 'T1001',
                'auth_mode' => 'simulated',
            ],
            'credentials' => [],
            'is_active' => true,
        ], $overrides));
    }

    public function test_ecr_branch_gets_a_signed_charge_ticket(): void
    {
        $this->cardSetting();

        $payload = $this->actingAs($this->admin)
            ->postJson(route('pos.card.ecr.ticket'), ['amount' => 12.5])
            ->assertOk()
            ->json();

        $this->assertTrue($payload['enabled']);
        $this->assertSame(60, $payload['expires_in']);
        $this->assertSame('http://127.0.0.1:17890', $payload['bridge_url']);
        $this->assertSame(
            'http://127.0.0.1:17890/ecr/charge',
            $payload['charge_url'],
        );
        $this->assertStringStartsWith('ECR-', $payload['reference']);

        $bridge = BranchDrawerSetting::where(
            'branch_id',
            $this->admin->branch_id,
        )->firstOrFail();

        $this->assertNotEmpty($bridge->secret);

        $claims = DrawerTicket::verify($bridge->secret, $payload['ticket']);

        $this->assertSame('ecr', $claims['typ']);
        $this->assertSame($this->admin->branch_id, $claims['bid']);
        $this->assertSame(1250, $claims['amt']);
        $this->assertSame('KES', $claims['cur']);
        $this->assertSame($payload['reference'], $claims['ref']);
        $this->assertSame('T1001', $claims['term']);
        $this->assertSame('simulated', $claims['mode']);
    }

    public function test_live_mode_is_carried_on_the_ticket(): void
    {
        $this->cardSetting([
            'config' => [
                'bridge_url' => 'http://10.0.0.20:17890',
                'bank_name' => 'Equity',
                'terminal_id' => 'T2002',
                'auth_mode' => 'live',
            ],
        ]);

        $payload = $this->actingAs($this->admin)
            ->postJson(route('pos.card.ecr.ticket'), ['amount' => 100])
            ->assertOk()
            ->json();

        $bridge = BranchDrawerSetting::where(
            'branch_id',
            $this->admin->branch_id,
        )->firstOrFail();

        $claims = DrawerTicket::verify($bridge->secret, $payload['ticket']);

        $this->assertSame('live', $claims['mode']);
        $this->assertSame(10000, $claims['amt']);
        $this->assertSame('http://10.0.0.20:17890/ecr/charge', $payload['charge_url']);
    }

    public function test_non_ecr_branches_issue_nothing(): void
    {
        $this->cardSetting([
            'provider' => 'card',
            'config' => ['auth_mode' => 'simulated'],
        ]);

        $this->actingAs($this->admin)
            ->postJson(route('pos.card.ecr.ticket'), ['amount' => 50])
            ->assertOk()
            ->assertJson(['enabled' => false]);

        $this->assertSame(0, BranchDrawerSetting::count());
    }

    public function test_switched_off_card_method_issues_nothing(): void
    {
        $this->cardSetting(['is_active' => false]);

        $this->actingAs($this->admin)
            ->postJson(route('pos.card.ecr.ticket'), ['amount' => 50])
            ->assertOk()
            ->assertJson([
                'enabled' => false,
                'error' => 'Card payments are switched off at this branch.',
            ]);
    }

    public function test_a_missing_bridge_url_is_explained(): void
    {
        $this->cardSetting([
            'config' => ['auth_mode' => 'simulated'],
        ]);

        $this->actingAs($this->admin)
            ->postJson(route('pos.card.ecr.ticket'), ['amount' => 50])
            ->assertStatus(422)
            ->assertJsonPath('enabled', true)
            ->assertJsonPath(
                'error',
                'Add the bridge URL in Payment Settings first.',
            );
    }

    public function test_amount_must_be_positive(): void
    {
        $this->cardSetting();

        $this->actingAs($this->admin)
            ->postJson(route('pos.card.ecr.ticket'), ['amount' => 0])
            ->assertStatus(422)
            ->assertJsonValidationErrors('amount');
    }

    public function test_ecr_settings_save_the_bridge_and_share_the_gateway(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), [
                'method' => 'card',
                'provider' => 'ecr',
                'is_active' => true,
                'bank_name' => 'Equity',
                'terminal_id' => 'T1001',
                'auth_mode' => 'simulated',
                'bridge_url' => 'http://127.0.0.1:17890/',
            ])
            ->assertRedirect();

        $setting = BranchPaymentSetting::where(
            'branch_id',
            $this->admin->branch_id,
        )->where('method', 'card')->firstOrFail();

        $this->assertSame('ecr', $setting->provider);
        $this->assertTrue($setting->isEcr());
        $this->assertSame(
            'http://127.0.0.1:17890',
            $setting->configValue('bridge_url'),
        );

        $this->actingAs($this->admin)
            ->get(route('payment-settings.index'))
            ->assertInertia(fn (Assert $page) => $page
                ->where('paymentMethods.card_gateway', 'ecr')
                ->where('paymentMethods.card_terminal.bridge_url', 'http://127.0.0.1:17890')
                ->where('paymentMethods.card_terminal.terminal_id', 'T1001')
                ->where('settings.0.bridge_url', 'http://127.0.0.1:17890')
            );
    }

    public function test_ecr_settings_require_a_bridge_url(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), [
                'method' => 'card',
                'provider' => 'ecr',
                'is_active' => true,
                'auth_mode' => 'simulated',
            ])
            ->assertSessionHasErrors('bridge_url');

        $this->assertSame(0, BranchPaymentSetting::count());
    }

    public function test_live_ecr_settings_require_a_terminal_id(): void
    {
        $this->actingAs($this->admin)
            ->post(route('payment-settings.store'), [
                'method' => 'card',
                'provider' => 'ecr',
                'is_active' => true,
                'auth_mode' => 'live',
                'bridge_url' => 'http://127.0.0.1:17890',
            ])
            ->assertSessionHasErrors('terminal_id');
    }
}
