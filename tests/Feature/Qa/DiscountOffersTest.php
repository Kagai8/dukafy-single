<?php

namespace Tests\Feature\Qa;

use App\Models\Discount;
use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\Quotation;
use App\Models\User;

/**
 * QA: Discounts & offers — approval, retail-only pricing, overlap rules,
 * expiry, extension and bulk campaigns.
 */
class DiscountOffersTest extends QaTestCase
{
    private function submitOffer(
        array $productIds,
        string $type = 'percent',
        float $value = 15,
        ?string $startsAt = null,
        ?string $endsAt = null,
        string $label = 'QA Offer'
    ): Discount {
        $payload = [
            'label' => $label,
            'type' => $type,
            'value' => $value,
            'product_ids' => $productIds,
        ];

        if ($startsAt) {
            $payload['starts_at'] = $startsAt;
        }
        if ($endsAt) {
            $payload['ends_at'] = $endsAt;
        }

        $this->actingAs($this->admin)->post(route('discounts.store'), $payload)->assertRedirect();

        return Discount::latest('id')->firstOrFail();
    }

    private function liveOffer(array $productIds, float $value = 15, string $type = 'percent'): Discount
    {
        $discount = $this->submitOffer($productIds, $type, $value);
        $this->actingAs($this->admin)->post(route('discounts.approve', $discount))->assertSessionHas('success');

        return $discount->fresh();
    }

    /**
     * @return array{0: PosSale, 1: \App\Models\PosSaleItem}
     */
    private function sell(int $qty, float $price, string $priceType = 'retail'): array
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => $qty, 'price' => $price, 'priceType' => $priceType],
            ],
            'payments' => [['amount' => $qty * $price, 'method' => 'cash']],
        ])->assertRedirect();

        $sale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();

        return [$sale, $sale->items()->firstOrFail()];
    }

    public function test_pending_offer_does_not_price_a_sale(): void
    {
        $this->submitOffer([$this->productA->id]);

        [$sale, $item] = $this->sell(2, 100);

        $this->assertEquals(200, (float) $sale->total_amount);
        $this->assertSame('retail', $item->price_category);
        $this->assertNull($item->discount_id);
        $this->assertEquals(0, (float) $item->discount_amount);
    }

    public function test_approved_offer_reprices_retail_lines_and_records_the_discount(): void
    {
        $discount = $this->liveOffer([$this->productA->id], 15);

        [$sale, $item] = $this->sell(2, 85);

        $this->assertEquals(170, (float) $sale->total_amount);
        $this->assertSame('offer', $item->price_category);
        $this->assertSame($discount->id, $item->discount_id);
        $this->assertEquals(85, (float) $item->unit_price);
        $this->assertEquals(30, (float) $item->discount_amount, '15 off per unit times two units.');
    }

    public function test_wholesale_and_special_tiers_bypass_a_live_offer(): void
    {
        $this->liveOffer([$this->productA->id], 15);

        $this->productA->update(['special_price' => 95]);

        [, $wholesale] = $this->sell(1, 80, 'wholesale');
        $this->assertSame('wholesale', $wholesale->price_category);
        $this->assertNull($wholesale->discount_id);
        $this->assertEquals(80, (float) $wholesale->unit_price);

        [, $special] = $this->sell(1, 95, 'special');
        $this->assertSame('special', $special->price_category);
        $this->assertNull($special->discount_id);
        $this->assertEquals(95, (float) $special->unit_price);
    }

    public function test_manual_price_override_is_still_allowed_under_an_offer(): void
    {
        $this->liveOffer([$this->productA->id], 15);

        [, $item] = $this->sell(1, 70, 'manual');

        $this->assertSame('manual', $item->price_category);
        $this->assertNull($item->discount_id);
        $this->assertEquals(70, (float) $item->unit_price);
    }

    public function test_stale_retail_price_is_rejected_when_an_offer_is_live(): void
    {
        $this->liveOffer([$this->productA->id], 15);

        $response = $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => 1, 'price' => 100, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 100, 'method' => 'cash']],
        ])->assertRedirect();

        $this->assertStringContainsString('price for QA Widget A changed', (string) session('error'));
        $response->assertSessionHas('error');
        $this->assertSame(0, PosSale::withoutGlobalScopes()->count(), 'A rejected price must not create a sale.');
    }

    public function test_overlapping_offer_for_the_same_product_is_refused(): void
    {
        $this->submitOffer([$this->productA->id], 'percent', 10, now()->toDateString(), now()->addDays(5)->toDateString(), 'First');

        $this->actingAs($this->admin)->post(route('discounts.store'), [
            'label' => 'Second',
            'type' => 'percent',
            'value' => 20,
            'starts_at' => now()->addDays(2)->toDateString(),
            'ends_at' => now()->addDays(8)->toDateString(),
            'product_ids' => [$this->productA->id],
        ])->assertSessionHasErrors('product_ids');

        $this->assertSame(1, Discount::count());
    }

    public function test_back_to_back_windows_are_accepted(): void
    {
        $this->submitOffer([$this->productA->id], 'percent', 10, now()->toDateString(), now()->addDays(5)->toDateString(), 'First');

        $this->actingAs($this->admin)->post(route('discounts.store'), [
            'label' => 'Second',
            'type' => 'percent',
            'value' => 20,
            'starts_at' => now()->addDays(6)->toDateString(),
            'ends_at' => now()->addDays(10)->toDateString(),
            'product_ids' => [$this->productA->id],
        ])->assertSessionHas('success');

        $this->assertSame(2, Discount::count());
    }

    public function test_bulk_campaign_creates_one_offer_with_every_product(): void
    {
        $discount = $this->liveOffer([$this->productA->id, $this->productB->id], 10);

        $this->assertSame(2, $discount->products()->count());

        [, $itemA] = $this->sell(1, 90);
        $this->assertSame('offer', $itemA->price_category);
        $this->assertEquals(90, (float) $itemA->unit_price);
    }

    public function test_bulk_campaign_that_hits_one_conflict_is_refused_whole(): void
    {
        $this->submitOffer([$this->productA->id], 'percent', 10, null, null, 'On A');

        $this->actingAs($this->admin)->post(route('discounts.store'), [
            'label' => 'Bulk on A and B',
            'type' => 'percent',
            'value' => 20,
            'product_ids' => [$this->productA->id, $this->productB->id],
        ])->assertSessionHasErrors('product_ids');

        $this->assertSame(1, Discount::count(), 'The conflicting batch must write nothing.');
        $this->assertSame(0, $this->productB->fresh()->discounts()->count());
    }

    public function test_expired_offer_stops_pricing_and_the_command_marks_it_expired(): void
    {
        $discount = Discount::create([
            'label' => 'Lapsed offer',
            'type' => 'percent',
            'value' => 15,
            'starts_at' => now()->subDays(10),
            'ends_at' => now()->subDay(),
            'status' => Discount::STATUS_APPROVED,
            'created_by' => $this->admin->id,
            'approved_by' => $this->admin->id,
            'approved_at' => now()->subDays(10),
        ]);
        $discount->products()->sync([$this->productA->id]);

        $this->artisan('discounts:expire')->assertSuccessful();
        $this->assertSame(Discount::STATUS_EXPIRED, $discount->fresh()->status);

        [$sale, $item] = $this->sell(1, 100);
        $this->assertEquals(100, (float) $sale->total_amount);
        $this->assertSame('retail', $item->price_category);
        $this->assertNull($item->discount_id);
    }

    public function test_approver_can_extend_an_expired_offer_and_it_lives_again(): void
    {
        $discount = Discount::create([
            'label' => 'Revive me',
            'type' => 'percent',
            'value' => 20,
            'starts_at' => now()->subDays(10),
            'ends_at' => now()->subDay(),
            'status' => Discount::STATUS_EXPIRED,
            'created_by' => $this->admin->id,
            'approved_by' => $this->admin->id,
            'approved_at' => now()->subDays(10),
        ]);
        $discount->products()->sync([$this->productA->id]);

        $this->actingAs($this->admin)
            ->post(route('discounts.extend', $discount), ['ends_at' => now()->addDays(3)->toDateString()])
            ->assertSessionHas('success');

        $this->assertSame(Discount::STATUS_APPROVED, $discount->fresh()->status);

        [, $item] = $this->sell(1, 80);
        $this->assertSame('offer', $item->price_category);
    }

    public function test_reject_requires_a_reason_and_the_offer_never_applies(): void
    {
        $discount = $this->submitOffer([$this->productA->id]);

        $this->actingAs($this->admin)
            ->post(route('discounts.reject', $discount), ['reject_reason' => ''])
            ->assertSessionHasErrors('reject_reason');

        $this->actingAs($this->admin)
            ->post(route('discounts.reject', $discount), ['reject_reason' => 'Margin too thin'])
            ->assertSessionHas('success');

        $this->assertSame(Discount::STATUS_REJECTED, $discount->fresh()->status);
        $this->assertSame('Margin too thin', $discount->fresh()->reject_reason);

        [, $item] = $this->sell(1, 100);
        $this->assertSame('retail', $item->price_category);
    }

    public function test_cancelling_a_live_offer_restores_the_retail_price(): void
    {
        $discount = $this->liveOffer([$this->productA->id], 15);

        $this->actingAs($this->admin)
            ->post(route('discounts.cancel', $discount))
            ->assertSessionHas('success');

        $this->assertSame(Discount::STATUS_CANCELLED, $discount->fresh()->status);

        [$sale] = $this->sell(1, 100);
        $this->assertEquals(100, (float) $sale->total_amount);
    }

    public function test_flat_amount_must_stay_below_retail_and_percent_below_100(): void
    {
        $this->actingAs($this->admin)->post(route('discounts.store'), [
            'label' => 'Too much',
            'type' => 'percent',
            'value' => 120,
            'product_ids' => [$this->productA->id],
        ])->assertSessionHasErrors('value');

        $this->actingAs($this->admin)->post(route('discounts.store'), [
            'label' => 'Too much flat',
            'type' => 'amount',
            'value' => 100,
            'product_ids' => [$this->productA->id],
        ])->assertSessionHasErrors('value');

        $this->assertSame(0, Discount::count());
    }

    public function test_invoice_and_quotation_store_the_offer_columns(): void
    {
        $discount = $this->liveOffer([$this->productA->id], 15);

        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 2, 'unit_price' => 85, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('invoices.index'));

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
        $invoiceItem = $invoice->items()->firstOrFail();

        $this->assertEquals(170, (float) $invoice->total_amount);
        $this->assertSame('offer', $invoiceItem->price_category);
        $this->assertSame($discount->id, $invoiceItem->discount_id);
        $this->assertEquals(30, (float) $invoiceItem->discount_amount);

        $this->actingAs($this->admin)->post(route('quotations.store'), [
            'customer_id' => $this->customer->id,
            'quotation_date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 1, 'unit_price' => 85, 'price_category' => 'retail'],
            ],
        ])->assertRedirect();

        $quotation = Quotation::withoutGlobalScopes()->latest('id')->firstOrFail();
        $quotationItem = $quotation->items()->firstOrFail();

        $this->assertSame('offer', $quotationItem->price_category);
        $this->assertSame($discount->id, $quotationItem->discount_id);
        $this->assertEquals(15, (float) $quotationItem->discount_amount);
    }

    public function test_approval_notifies_the_submitter_and_requires_the_permission(): void
    {
        $submitter = User::create([
            'name' => 'QA Submitter',
            'email' => 'qa.submitter@example.test',
            'password' => bcrypt('secret'),
            'branch_id' => $this->warehouse->id,
        ]);
        $submitter->givePermissionTo(['access-discounts', 'create-discount']);

        $this->actingAs($submitter)->post(route('discounts.store'), [
            'label' => 'Submitter offer',
            'type' => 'percent',
            'value' => 10,
            'product_ids' => [$this->productA->id],
        ])->assertRedirect();

        $discount = Discount::latest('id')->firstOrFail();
        $this->assertSame($submitter->id, $discount->created_by);

        $this->actingAs($submitter)
            ->post(route('discounts.approve', $discount))
            ->assertForbidden();

        $this->actingAs($this->admin)
            ->post(route('discounts.approve', $discount))
            ->assertSessionHas('success');

        $this->assertSame(1, $submitter->fresh()->notifications()->count(), 'The submitter gets an in-app bell notification on approval.');

        $outsider = User::create([
            'name' => 'QA Outsider',
            'email' => 'qa.outsider@example.test',
            'password' => bcrypt('secret'),
            'branch_id' => $this->warehouse->id,
        ]);
        $this->actingAs($outsider)->post(route('discounts.store'), [
            'label' => 'Forbidden offer',
            'type' => 'percent',
            'value' => 10,
            'product_ids' => [$this->productB->id],
        ])->assertForbidden();
    }
}
