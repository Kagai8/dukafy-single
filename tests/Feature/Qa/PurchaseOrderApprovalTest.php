<?php

namespace Tests\Feature\Qa;

use App\Models\Branch;
use App\Models\PurchaseOrder;
use App\Models\User;
use App\Notifications\SystemAlert;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * QA: shop purchase orders wait for a permission holder before reaching the
 * supplier; warehouse branches order directly.
 */
class PurchaseOrderApprovalTest extends QaTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->branch->forceFill(['receives_supplier_deliveries' => true])->save();
    }

    private function member(Branch $branch, array $permissions): User
    {
        $user = User::create([
            'name' => 'QA Buyer '.Str::random(4),
            'email' => 'qa.buyer.'.Str::lower(Str::random(6)).'@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $branch->id,
            'is_active' => true,
        ]);

        $user->givePermissionTo($permissions);

        return $user;
    }

    private function raiseShopOrder(User $user, bool $markOrdered = true): PurchaseOrder
    {
        $this->actingAs($user)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->branch->id,
            'order_date' => now()->toDateString(),
            'mark_ordered' => $markOrdered,
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 2, 'cost' => 60],
            ],
        ])->assertRedirect();

        return PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    public function test_shop_order_without_an_approver_waits_for_approval(): void
    {
        Notification::fake();

        $clerk = $this->member($this->branch, [
            'access-purchase-orders',
            'create-purchase-order',
            'edit-purchase-order',
            'view-purchase-order',
        ]);

        $po = $this->raiseShopOrder($clerk);

        $this->assertSame('pending_approval', $po->status);
        $this->assertNull($po->approved_by_id);
        Notification::assertSentTo($this->admin, SystemAlert::class);
    }

    public function test_shop_order_raised_by_an_approver_goes_straight_out(): void
    {
        $this->assertTrue($this->admin->can('approve-purchase-orders'));

        $po = $this->raiseShopOrder($this->admin);

        $this->assertSame('ordered', $po->status);
        $this->assertSame($this->admin->id, $po->approved_by_id);
    }

    public function test_warehouse_order_still_skips_approval(): void
    {
        $clerk = $this->member($this->warehouse, [
            'access-purchase-orders',
            'create-purchase-order',
            'edit-purchase-order',
            'view-purchase-order',
        ]);

        $this->actingAs($clerk)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'mark_ordered' => true,
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 3, 'cost' => 60],
            ],
        ])->assertRedirect();

        $po = PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();

        $this->assertSame('ordered', $po->status);
        $this->assertSame($clerk->id, $po->approved_by_id);
    }

    public function test_only_permission_holders_can_release_a_pending_order(): void
    {
        $clerk = $this->member($this->branch, [
            'access-purchase-orders',
            'create-purchase-order',
            'edit-purchase-order',
            'view-purchase-order',
        ]);
        $po = $this->raiseShopOrder($clerk);

        $this->actingAs($clerk)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertSessionHas('flash.error');

        $this->assertSame('pending_approval', $po->fresh()->status);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertSessionHas('flash.success');

        $po->refresh();

        $this->assertSame('ordered', $po->status);
        $this->assertSame($this->admin->id, $po->approved_by_id);
        $this->assertNotNull($po->approved_at);
    }

    public function test_reject_returns_the_order_to_draft_with_a_reason(): void
    {
        $clerk = $this->member($this->branch, [
            'access-purchase-orders',
            'create-purchase-order',
            'edit-purchase-order',
            'view-purchase-order',
        ]);
        $po = $this->raiseShopOrder($clerk);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.reject', $po))
            ->assertSessionHasErrors('reason');

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.reject', $po), [
                'reason' => 'Quantities are too high for this week.',
            ])
            ->assertSessionHas('flash.success');

        $po->refresh();

        $this->assertSame('draft', $po->status);
        $this->assertSame('Quantities are too high for this week.', $po->approval_notes);
        $this->assertNull($po->approved_by_id);
        $this->assertNull($po->approved_at);
    }

    public function test_shop_orders_cannot_be_emailed_before_approval(): void
    {
        $this->supplier->forceFill(['email' => 'supplier@example.test'])->save();

        $clerk = $this->member($this->branch, [
            'access-purchase-orders',
            'create-purchase-order',
            'edit-purchase-order',
            'view-purchase-order',
        ]);

        $po = $this->raiseShopOrder($clerk, markOrdered: false);
        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po))
            ->assertSessionHasErrors('status');

        $po->refresh();
        $this->assertSame('draft', $po->status);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertSessionHas('flash.success');

        $this->assertSame('ordered', $po->fresh()->status);
    }

    public function test_approvers_can_filter_the_register_by_pending_approval(): void
    {
        $clerk = $this->member($this->branch, [
            'access-purchase-orders',
            'create-purchase-order',
            'edit-purchase-order',
            'view-purchase-order',
        ]);
        $po = $this->raiseShopOrder($clerk);

        $response = $this->actingAs($this->admin)
            ->get(route('purchase-orders.index', ['status' => 'pending_approval']));

        $response->assertOk();
        $response->assertInertia(fn (Assert $page) => $page
            ->component('purchase-orders/index')
            ->where('canApprove', true)
            ->where('stats.pending_approval_count', 1)
            ->has('purchaseOrders.data', 1)
            ->where('purchaseOrders.data.0.po_number', $po->po_number)
            ->where('purchaseOrders.data.0.can_approve', true)
            ->where('purchaseOrders.data.0.requires_approval', true));
    }
}
