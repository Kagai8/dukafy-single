<?php

namespace Tests\Feature\Qa;

use App\Models\ActivityLog;
use App\Models\Invoice;

class ActivityLogTest extends QaTestCase
{
    public function test_invoice_creation_is_attributed_and_captured(): void
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 1, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('invoices.index'));

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();

        $log = ActivityLog::query()
            ->where('auditable_type', Invoice::class)
            ->where('auditable_id', $invoice->id)
            ->where('event', 'created')
            ->firstOrFail();

        $this->assertSame($this->admin->id, $log->user_id);
        $this->assertSame($invoice->invoice_number, $log->changes['invoice_number']);
        $this->assertSame($invoice->branch_id, $log->branch_id);
    }

    public function test_user_updates_never_capture_the_password_hash(): void
    {
        $this->actingAs($this->admin);

        $this->customer->update(['name' => 'Renamed Customer']);

        $this->admin->update(['password' => bcrypt('a-new-secret')]);

        $passwordLog = ActivityLog::query()
            ->where('auditable_type', $this->admin::class)
            ->where('auditable_id', $this->admin->id)
            ->where('event', 'updated')
            ->first();

        $this->assertNull($passwordLog, 'A password-only update must not be logged with its value.');

        $customerLog = ActivityLog::query()
            ->where('auditable_type', $this->customer::class)
            ->where('auditable_id', $this->customer->id)
            ->where('event', 'updated')
            ->firstOrFail();

        $this->assertSame('Renamed Customer', $customerLog->changes['name']);
    }
}
