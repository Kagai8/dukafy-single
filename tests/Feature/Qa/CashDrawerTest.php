<?php

namespace Tests\Feature\Qa;

use App\Models\BranchDrawerSetting;
use App\Models\DrawerOpen;
use App\Models\Payment;
use App\Models\PosSale;
use App\Models\PosSession;
use App\Support\DrawerTicket;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the cash drawer opens only for a real, completed sale at the cashier's
 * branch, the ticket is signed and short-lived, and every attempt is audited.
 */
class CashDrawerTest extends QaTestCase
{
    private function settings(array $overrides = []): BranchDrawerSetting
    {
        $setting = BranchDrawerSetting::query()->firstOrCreate(
            ['branch_id' => $this->admin->branch_id],
            [
                'enabled' => true,
                'trigger' => 'all',
                'bridge_url' => 'http://127.0.0.1:17890',
                'transport' => 'simulator',
                'device' => null,
                'baud' => 9600,
            ],
        );

        if ($overrides !== []) {
            $setting->update($overrides);
        }

        return $setting->refresh();
    }

    private function saleWithPayment(string $method = 'cash', ?int $branchId = null): PosSale
    {
        $branchId ??= $this->admin->branch_id;

        $session = PosSession::firstOrCreate(
            ['user_id' => $this->admin->id, 'branch_id' => $branchId, 'status' => 'open'],
            ['opening_cash' => 0, 'start_time' => now()],
        );

        $sale = PosSale::create([
            'branch_id' => $branchId,
            'user_id' => $this->admin->id,
            'customer_id' => $this->walkIn->id,
            'pos_session_id' => $session->id,
            'receipt_number' => 'RCP-'.strtoupper(Str::random(8)),
            'total_amount' => 200,
            'tax_amount' => 0,
            'status' => 'completed',
            'tendered_amount' => 200,
            'change_amount' => 0,
        ]);

        Payment::create([
            'branch_id' => $branchId,
            'user_id' => $this->admin->id,
            'payable_type' => PosSale::class,
            'payable_id' => $sale->id,
            'method' => $method,
            'amount' => 200,
            'status' => 'completed',
            'payment_date' => now(),
        ]);

        return $sale;
    }

    public function test_completed_sale_gets_a_signed_ticket_and_an_audit_row(): void
    {
        $setting = $this->settings();
        $sale = $this->saleWithPayment();

        $response = $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.ticket'), ['sale_id' => $sale->id])
            ->assertOk();

        $payload = $response->json();

        $this->assertTrue($payload['enabled']);
        $this->assertSame(60, $payload['expires_in']);
        $this->assertSame('http://127.0.0.1:17890', $payload['bridge_url']);
        $this->assertSame('http://127.0.0.1:17890/drawer/open', $payload['open_url']);

        $claims = DrawerTicket::verify($setting->secret, $payload['ticket']);

        $this->assertSame($this->admin->branch_id, $claims['bid']);
        $this->assertSame($sale->id, $claims['sid']);
        $this->assertSame($sale->receipt_number, $claims['rcp']);
        $this->assertSame('simulator', $claims['tr']);

        $audit = DrawerOpen::findOrFail($payload['audit_id']);

        $this->assertSame('issued', $audit->result);
        $this->assertSame($sale->id, $audit->pos_sale_id);
        $this->assertSame('all', $audit->trigger);
    }

    public function test_disabled_drawer_issues_nothing(): void
    {
        $this->settings(['enabled' => false]);
        $sale = $this->saleWithPayment();

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.ticket'), ['sale_id' => $sale->id])
            ->assertOk()
            ->assertJson(['enabled' => false]);

        $this->assertSame(0, DrawerOpen::count());
    }

    public function test_parked_sale_cannot_open_the_drawer(): void
    {
        $this->settings();
        $sale = $this->saleWithPayment();
        $sale->update(['status' => 'parked']);

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.ticket'), ['sale_id' => $sale->id])
            ->assertStatus(422)
            ->assertJsonPath('enabled', true);

        $this->assertSame(0, DrawerOpen::count());
    }

    public function test_sale_from_another_branch_is_not_visible(): void
    {
        $this->settings();
        $otherSale = $this->saleWithPayment('cash', $this->branch->id);

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.ticket'), ['sale_id' => $otherSale->id])
            ->assertNotFound();

        $this->assertSame(0, DrawerOpen::count());
    }

    public function test_cash_only_policy_skips_non_cash_sales(): void
    {
        $this->settings(['trigger' => 'cash']);
        $cashSale = $this->saleWithPayment('cash');
        $cardSale = $this->saleWithPayment('card');

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.ticket'), ['sale_id' => $cashSale->id])
            ->assertOk();

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.ticket'), ['sale_id' => $cardSale->id])
            ->assertStatus(422);

        $this->assertSame(1, DrawerOpen::count());
    }

    public function test_result_updates_the_audit_and_the_last_test_status(): void
    {
        $this->settings();

        $payload = $this->actingAs($this->admin)
            ->postJson(route('payment-settings.drawer.test'))
            ->assertOk()
            ->json();

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.result'), [
                'audit_id' => $payload['audit_id'],
                'result' => 'opened',
                'detail' => null,
            ])
            ->assertOk()
            ->assertJson(['updated' => true]);

        $audit = DrawerOpen::findOrFail($payload['audit_id']);

        $this->assertSame('opened', $audit->result);
        $this->assertNotNull($audit->completed_at);
        $this->assertSame('ok', $this->settings()->last_test_status);
    }

    public function test_result_endpoint_ignores_repeats_and_other_branches(): void
    {
        $this->settings();
        $audit = DrawerOpen::create([
            'branch_id' => $this->branch->id,
            'user_id' => $this->admin->id,
            'trigger' => 'all',
            'result' => 'issued',
            'issued_at' => now(),
        ]);

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.result'), [
                'audit_id' => $audit->id,
                'result' => 'opened',
            ])
            ->assertOk()
            ->assertJson(['updated' => false]);

        $this->assertSame('issued', $audit->fresh()->result);
    }

    public function test_settings_validate_the_transport_device_pair(): void
    {
        $this->actingAs($this->admin)->put(route('payment-settings.drawer.update'), [
            'enabled' => true,
            'trigger' => 'all',
            'bridge_url' => 'http://127.0.0.1:17890',
            'transport' => 'tcp',
            'device' => 'nonsense',
        ])->assertSessionHasErrors('device');

        $this->actingAs($this->admin)->put(route('payment-settings.drawer.update'), [
            'enabled' => true,
            'trigger' => 'all',
            'bridge_url' => 'http://127.0.0.1:17890',
            'transport' => 'serial',
            'device' => '/dev/ttyUSB0',
            'baud' => 19200,
        ])->assertSessionHasNoErrors();

        $setting = $this->settings();

        $this->assertSame('serial', $setting->transport);
        $this->assertSame('/dev/ttyUSB0', $setting->device);
        $this->assertSame(19200, $setting->baud);

        $this->actingAs($this->admin)->put(route('payment-settings.drawer.update'), [
            'enabled' => true,
            'trigger' => 'all',
            'bridge_url' => 'http://127.0.0.1:17890',
            'transport' => 'simulator',
            'device' => '/dev/ttyUSB0',
        ])->assertSessionHasNoErrors();

        $this->assertNull($this->settings()->device);
    }

    public function test_secret_can_be_revealed_and_rotated(): void
    {
        $setting = $this->settings();
        $original = $setting->secret;

        $this->actingAs($this->admin)
            ->getJson(route('payment-settings.drawer.secret'))
            ->assertOk()
            ->assertJson(['secret' => $original]);

        $rotated = $this->actingAs($this->admin)
            ->postJson(route('payment-settings.drawer.regenerate'))
            ->assertOk()
            ->json('secret');

        $this->assertNotSame($original, $rotated);
        $this->assertSame($rotated, $this->settings()->secret);
    }

    public function test_payment_settings_page_exposes_drawer_state(): void
    {
        $this->settings();

        $this->actingAs($this->admin)
            ->get(route('payment-settings.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('payment-settings/index')
                ->where('drawer.enabled', true)
                ->where('drawer.transport', 'simulator')
                ->where('drawer.secret_set', true));
    }

    public function test_ticket_expiry_is_enforced_by_the_signer(): void
    {
        $setting = $this->settings();
        $expired = DrawerTicket::issue(
            $setting->secret,
            $this->admin->branch_id,
            $this->admin->id,
            null,
            null,
            -30,
        );

        $this->expectExceptionMessage('expired');

        DrawerTicket::verify($setting->secret, $expired);
    }
}
