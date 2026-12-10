<?php

namespace Tests\Feature\Qa;

use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\PosSaleItem;
use App\Models\Quotation;
use App\Models\SaleItem;

/**
 * QA: lines keep the product name/SKU they were sold (or quoted) under, so a
 * later catalogue rename never rewrites historical documents.
 */
class ProductSnapshotTest extends QaTestCase
{
    public function test_invoice_lines_keep_the_name_and_sku_used_at_sale_time(): void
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
        $line = $invoice->items()->firstOrFail();

        $this->assertSame('QA Widget A', $line->product_name);
        $this->assertNotNull($line->product_sku);

        $line->product->update(['name' => 'QA Widget A Renamed', 'sku' => 'RENAMED-SKU']);

        $this->assertSame('QA Widget A', $line->fresh()->product_name, 'A rename must not rewrite the issued invoice.');
        $this->assertSame($line->product_sku, $line->fresh()->product_sku);
    }

    public function test_pos_lines_keep_the_name_and_sku_used_at_sale_time(): void
    {
        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => 1, 'price' => 100, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 100, 'method' => 'cash']],
        ])->assertRedirect();

        $sale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
        $posLine = $sale->items()->firstOrFail();
        $ledgerLine = SaleItem::query()
            ->where('source_item_type', PosSaleItem::class)
            ->where('source_item_id', $posLine->id)
            ->firstOrFail();

        $this->assertSame('QA Widget A', $posLine->product_name);
        $this->assertSame('QA Widget A', $ledgerLine->product_name);

        $this->productA->update(['name' => 'QA Widget A Renamed']);

        $this->assertSame('QA Widget A', $posLine->fresh()->product_name);
        $this->assertSame('QA Widget A', $ledgerLine->fresh()->product_name);
    }

    public function test_quotation_conversion_keeps_snapshots_and_uses_the_document_number_series(): void
    {
        $this->actingAs($this->admin)->post(route('quotations.store'), [
            'customer_id' => $this->customer->id,
            'quotation_date' => now()->toDateString(),
            'valid_until' => now()->addDays(14)->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 2, 'unit_price' => 100, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('quotations.index'));

        $quotation = Quotation::latest('id')->firstOrFail();
        $this->assertStringStartsWith('QT-'.now()->year.'-', $quotation->quotation_number);

        $this->productA->update(['name' => 'QA Widget A Renamed', 'sku' => 'RENAMED-SKU']);

        $this->actingAs($this->admin)
            ->post(route('quotations.convert', $quotation->id))
            ->assertRedirect();

        $invoice = Invoice::withoutGlobalScopes()
            ->where('quotation_id', $quotation->id)
            ->firstOrFail();
        $line = $invoice->items()->firstOrFail();

        $this->assertStringStartsWith('INV-'.now()->year.'-', $invoice->invoice_number);
        $this->assertSame('QA Widget A', $line->product_name, 'Conversion must carry the quoted name forward.');
        $this->assertNotSame('RENAMED-SKU', $line->product_sku);
    }
}
