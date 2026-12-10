<?php

namespace Tests\Feature\Qa;

use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\StockTransfer;

/**
 * QA: document numbering and payment idempotency.
 */
class DocumentIntegrityTest extends QaTestCase
{
    private function createInvoice(int $quantity = 1): Invoice
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => $quantity, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('invoices.index'));

        return Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    private function sell(int $qty, float $price, ?string $idempotencyKey): PosSale
    {
        $payload = [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => $qty, 'price' => $price, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => $qty * $price, 'method' => 'cash']],
        ];

        if ($idempotencyKey !== null) {
            $payload['idempotency_key'] = $idempotencyKey;
        }

        $this->actingAs($this->admin)->post(route('pos.store'), $payload)->assertRedirect();

        return PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    public function test_invoice_numbers_increase_without_gaps_or_reuse(): void
    {
        $first = $this->createInvoice();
        $second = $this->createInvoice();
        $third = $this->createInvoice();

        $numbers = [$first->invoice_number, $second->invoice_number, $third->invoice_number];
        $this->assertSame($numbers, array_values(array_unique($numbers)));
        $this->assertStringStartsWith('INV-'.now()->year.'-', $first->invoice_number);
        $this->assertSame((int) substr($first->invoice_number, -6) + 1, (int) substr($second->invoice_number, -6));
        $this->assertSame((int) substr($second->invoice_number, -6) + 1, (int) substr($third->invoice_number, -6));
    }

    public function test_invoice_number_is_not_reused_after_soft_delete(): void
    {
        $first = $this->createInvoice();
        $first->delete();
        $this->assertSoftDeleted('invoices', ['id' => $first->id]);

        $second = $this->createInvoice();

        $this->assertNotSame($first->invoice_number, $second->invoice_number, 'A soft-deleted invoice must never release its number.');
        $this->assertSame((int) substr($first->invoice_number, -6) + 1, (int) substr($second->invoice_number, -6));
    }

    public function test_transfer_references_are_sequential(): void
    {
        $create = function (): StockTransfer {
            $this->actingAs($this->admin)->post(route('stock-transfers.store'), [
                'source_branch_id' => $this->warehouse->id,
                'destination_branch_id' => $this->branch->id,
                'transfer_date' => now()->toDateString(),
                'items' => [['product_id' => $this->productA->id, 'quantity' => 1]],
            ])->assertRedirect();

            return StockTransfer::withoutGlobalScopes()->latest('id')->firstOrFail();
        };

        $first = $create();
        $second = $create();

        $this->assertMatchesRegularExpression('/^TR-\d{6}$/', $first->reference);
        $this->assertSame((int) substr($first->reference, -6) + 1, (int) substr($second->reference, -6));
    }

    public function test_replayed_checkout_with_the_same_key_rings_one_sale(): void
    {
        $before = $this->qty($this->productA, $this->warehouse);

        $first = $this->sell(2, 100, 'qa-retry-key-1');
        $second = $this->sell(2, 100, 'qa-retry-key-1');

        $this->assertSame($first->id, $second->id, 'Replay must return the original sale.');
        $this->assertSame(1, PosSale::withoutGlobalScopes()->count());
        $this->assertSame($before - 2, $this->qty($this->productA, $this->warehouse), 'Replay must not deduct stock twice.');
    }

    public function test_distinct_keys_ring_distinct_sales(): void
    {
        $before = $this->qty($this->productA, $this->warehouse);

        $first = $this->sell(1, 100, 'qa-key-a');
        $second = $this->sell(1, 100, 'qa-key-b');

        $this->assertNotSame($first->id, $second->id);
        $this->assertSame(2, PosSale::withoutGlobalScopes()->count());
        $this->assertSame($before - 2, $this->qty($this->productA, $this->warehouse));
    }

    public function test_checkout_without_a_key_still_completes(): void
    {
        $sale = $this->sell(1, 100, null);

        $this->assertSame('completed', $sale->status);
        $this->assertNull($sale->idempotency_key);
    }
}
