<?php

namespace Tests\Feature\Qa;

use App\Models\DrawerOpen;
use App\Models\DrawerSetting;
use App\Models\Payment;
use App\Models\PosSale;
use App\Models\PosSession;
use App\Support\DrawerTicket;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: the cash drawer opens only for a real, completed sale at the till, the
 * ticket is signed and short-lived, and every attempt is audited.
 */
class CashDrawerTest extends QaTestCase
{
    private function settings(array $overrides = []): DrawerSetting
    {
        $setting = DrawerSetting::query()->firstOrCreate(
            [],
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

    private function saleWithPayment(string $method = 'cash'): PosSale
    {
        $session = PosSession::firstOrCreate(
            ['user_id' => $this->admin->id, 'status' => 'open'],
            ['opening_cash' => 0, 'start_time' => now()],
        );

        $sale = PosSale::create([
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

        $this->assertSame(0, $claims['bid']);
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

    public function test_result_endpoint_ignores_repeats(): void
    {
        $this->settings();
        $audit = DrawerOpen::create([
            'user_id' => $this->admin->id,
            'trigger' => 'all',
            'result' => 'opened',
            'issued_at' => now(),
            'completed_at' => now(),
        ]);

        $this->actingAs($this->admin)
            ->postJson(route('pos.drawer.result'), [
                'audit_id' => $audit->id,
                'result' => 'opened',
            ])
            ->assertOk()
            ->assertJson(['updated' => false]);

        $this->assertSame('opened', $audit->fresh()->result);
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
            0,
            $this->admin->id,
            null,
            null,
            -30,
        );

        $this->expectExceptionMessage('expired');

        DrawerTicket::verify($setting->secret, $expired);
    }
}
