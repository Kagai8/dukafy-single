<?php

namespace Tests\Feature\Qa;

use App\Mail\PurchaseOrderMail;
use App\Models\PurchaseOrder;
use App\Models\PurchaseOrderEmail;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Mockery;

/**
 * QA: emailing a purchase order PDF to the supplier, and the evidence log
 * that records every attempt.
 */
class PurchaseOrderEmailTest extends QaTestCase
{
    private function createPo(): PurchaseOrder
    {
        $this->actingAs($this->admin)->post(route('purchase-orders.store'), [
            'supplier_id' => $this->supplier->id,
            'branch_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 10, 'cost' => 60],
            ],
        ])->assertRedirect();

        return PurchaseOrder::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function withSupplierEmail(): void
    {
        $this->supplier->update(['email' => 'orders@qa-supplier.test']);
    }

    public function test_the_success_message_reaches_the_next_page_as_a_shared_flash(): void
    {
        Mail::fake();
        $this->warehouse->update([
            'warehouse_pack' => 'advanced',
            'warehouse_features' => \App\Models\Branch::warehousePackFeatures('advanced'),
        ]);
        $this->withSupplierEmail();
        $po = $this->createPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->get('/warehousing?tab=inbound&branch='.$this->warehouse->id)
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where(
                'flash.success',
                "Purchase order {$po->po_number} emailed to orders@qa-supplier.test.",
            ));
    }

    public function test_refuses_to_send_when_the_supplier_has_no_email(): void
    {
        Mail::fake();
        $po = $this->createPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po))
            ->assertSessionHasErrors('recipient');

        Mail::assertNothingSent();
        $this->assertSame(0, PurchaseOrderEmail::count());
    }

    public function test_emails_the_pdf_to_the_supplier_and_records_evidence(): void
    {
        Mail::fake();
        $this->withSupplierEmail();
        $this->warehouse->update(['address' => '123 Industrial Area, Nairobi']);
        $po = $this->createPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po))
            ->assertRedirect()
            ->assertSessionHas('flash.success');

        Mail::assertSent(PurchaseOrderMail::class, function (PurchaseOrderMail $mail) use ($po) {
            $attachments = $mail->attachments();
            $html = (string) $mail->render();

            return $mail->hasTo('orders@qa-supplier.test')
                && $mail->purchaseOrder->id === $po->id
                && count($attachments) === 1
                && $attachments[0]->as === "PO_{$po->po_number}.pdf"
                && str_contains($html, '123 Industrial Area, Nairobi');
        });

        $log = PurchaseOrderEmail::firstOrFail();
        $this->assertSame($po->id, $log->purchase_order_id);
        $this->assertSame('orders@qa-supplier.test', $log->sent_to);
        $this->assertSame('sent', $log->status);
        $this->assertSame($this->admin->id, $log->sent_by_id);
    }

    public function test_only_draft_and_ordered_orders_can_be_emailed(): void
    {
        Mail::fake();
        $this->withSupplierEmail();
        $po = $this->createPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.mark-ordered', $po))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.receive', $po->fresh()))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po->fresh()))
            ->assertSessionHasErrors('status');

        Mail::assertNothingSent();
    }

    public function test_a_second_send_needs_explicit_confirmation(): void
    {
        Mail::fake();
        $this->withSupplierEmail();
        $po = $this->createPo();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po))
            ->assertRedirect();

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po->fresh()))
            ->assertSessionHasErrors('resend');

        Mail::assertSent(PurchaseOrderMail::class, 1);

        $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po->fresh()), ['resend' => true])
            ->assertRedirect();

        Mail::assertSent(PurchaseOrderMail::class, 2);
        $this->assertSame(2, PurchaseOrderEmail::where('status', 'sent')->count());
    }

    public function test_a_mail_failure_is_logged_and_reported_clearly(): void
    {
        $this->withSupplierEmail();
        $po = $this->createPo();

        $pending = Mockery::mock(\Illuminate\Mail\PendingMail::class);
        $pending->shouldReceive('send')->once()->andThrow(new \RuntimeException('SMTP connection refused'));

        $mailer = Mockery::mock();
        $mailer->shouldReceive('to')->once()->andReturn($pending);
        Mail::swap($mailer);

        $response = $this->actingAs($this->admin)
            ->post(route('purchase-orders.email', $po));

        $response->assertSessionHasErrors('recipient');
        $this->assertStringContainsString(
            'SMTP connection refused',
            session('errors')->first('recipient'),
        );

        $log = PurchaseOrderEmail::firstOrFail();
        $this->assertSame('failed', $log->status);
        $this->assertSame('SMTP connection refused', $log->error);
        $this->assertSame($this->admin->id, $log->sent_by_id);
    }

    public function test_users_without_purchase_order_access_are_forbidden(): void
    {
        Mail::fake();
        $this->withSupplierEmail();
        $po = $this->createPo();

        $clerk = User::create([
            'name' => 'QA Sales Clerk',
            'email' => 'qa.sales.'.Str::lower(Str::random(6)).'@example.test',
            'password' => Hash::make('password'),
            'branch_id' => $this->warehouse->id,
        ]);
        $clerk->givePermissionTo('access-warehousing');

        $this->actingAs($clerk)
            ->post(route('purchase-orders.email', $po))
            ->assertForbidden();

        Mail::assertNothingSent();
    }
}
