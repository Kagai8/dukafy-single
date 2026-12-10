<?php

namespace Tests\Feature\Qa;

use App\Models\CompanySetting;
use App\Models\Invoice;
use App\Models\PosSale;
use App\Models\Quotation;
use App\Models\Sale;
use App\Support\Tax;

/**
 * QA: tax snapshots stored on invoice, quotation, POS and sales-ledger lines.
 */
class TaxSnapshotTest extends QaTestCase
{
    private function enableTax(bool $inclusive = true, string $defaultClass = Tax::CLASS_STANDARD): void
    {
        CompanySetting::setTaxSettings([
            'tax_enabled' => true,
            'vat_registered' => true,
            'vat_number' => 'P051234567X',
            'default_tax_class' => $defaultClass,
            'prices_include_tax' => $inclusive,
        ]);
    }

    private function createInvoice(int $productId = 0, float $unitPrice = 100, int $quantity = 2): Invoice
    {
        $this->actingAs($this->admin)->post(route('invoices.store'), [
            'customer_id' => $this->customer->id,
            'invoice_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'payment_arrangement' => 'full',
            'items' => [
                ['product_id' => $productId ?: $this->productA->id, 'quantity' => $quantity, 'unit_price' => $unitPrice, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('invoices.index'));

        return Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
    }

    public function test_invoice_lines_stay_untaxed_while_tax_is_off(): void
    {
        $invoice = $this->createInvoice();

        $item = $invoice->items()->firstOrFail();

        $this->assertNull($item->tax_class);
        $this->assertEquals(0, (float) $item->tax_rate);
        $this->assertEquals(0, (float) $item->tax_amount);
        $this->assertEquals(200, (float) $item->sub_total);
        $this->assertEquals(0, (float) $invoice->tax_amount);
        $this->assertEquals(200, (float) $invoice->total_amount);
    }

    public function test_inclusive_tax_is_extracted_from_the_line_price(): void
    {
        $this->enableTax(inclusive: true);
        $this->productA->update(['tax_class' => Tax::CLASS_STANDARD, 'retail_price' => 116]);

        $invoice = $this->createInvoice($this->productA->id, 116, 2);
        $item = $invoice->items()->firstOrFail();

        $this->assertSame(Tax::CLASS_STANDARD, $item->tax_class);
        $this->assertEquals(0.16, (float) $item->tax_rate);
        $this->assertEquals(32, (float) $item->tax_amount);
        $this->assertEquals(232, (float) $item->sub_total, 'Inclusive gross stays the price the customer pays.');
        $this->assertEquals(32, (float) $invoice->tax_amount);
        $this->assertEquals(232, (float) $invoice->total_amount);
    }

    public function test_exclusive_tax_is_added_on_top_of_the_line_price(): void
    {
        $this->enableTax(inclusive: false);
        $this->productA->update(['tax_class' => Tax::CLASS_STANDARD]);

        $invoice = $this->createInvoice($this->productA->id, 100, 2);
        $item = $invoice->items()->firstOrFail();

        $this->assertEquals(32, (float) $item->tax_amount);
        $this->assertEquals(232, (float) $item->sub_total, 'Exclusive gross = net + tax.');
        $this->assertEquals(232, (float) $invoice->total_amount);
    }

    public function test_exempt_product_records_the_class_but_no_tax(): void
    {
        $this->enableTax(inclusive: true);
        $this->productA->update(['tax_class' => Tax::CLASS_EXEMPT, 'retail_price' => 116]);

        $invoice = $this->createInvoice($this->productA->id, 116, 1);
        $item = $invoice->items()->firstOrFail();

        $this->assertSame(Tax::CLASS_EXEMPT, $item->tax_class);
        $this->assertEquals(0, (float) $item->tax_amount);
        $this->assertEquals(116, (float) $invoice->total_amount);
    }

    public function test_quotation_snapshots_copy_onto_the_converted_invoice(): void
    {
        $this->enableTax(inclusive: true);
        $this->productA->update(['tax_class' => Tax::CLASS_STANDARD, 'retail_price' => 116]);

        $this->actingAs($this->admin)->post(route('quotations.store'), [
            'customer_id' => $this->customer->id,
            'quotation_date' => now()->toDateString(),
            'valid_until' => now()->addDays(14)->toDateString(),
            'items' => [
                ['product_id' => $this->productA->id, 'quantity' => 1, 'unit_price' => 116, 'price_category' => 'retail'],
            ],
        ])->assertRedirect(route('quotations.index'));

        $quote = Quotation::withoutGlobalScopes()->latest('id')->firstOrFail();
        $quoteItem = $quote->items()->firstOrFail();

        $this->assertSame(Tax::CLASS_STANDARD, $quoteItem->tax_class);
        $this->assertEquals(16, (float) $quoteItem->tax_amount);
        $this->assertEquals(16, (float) $quote->tax_amount);
        $this->assertEquals(116, (float) $quote->total_amount);

        $this->actingAs($this->admin)
            ->post(route('quotations.convert', $quote))
            ->assertRedirect(route('invoices.index'));

        $invoice = Invoice::withoutGlobalScopes()->latest('id')->firstOrFail();
        $invoiceItem = $invoice->items()->firstOrFail();

        $this->assertEquals(16, (float) $invoice->tax_amount);
        $this->assertSame(Tax::CLASS_STANDARD, $invoiceItem->tax_class);
        $this->assertEquals(0.16, (float) $invoiceItem->tax_rate);
        $this->assertEquals(16, (float) $invoiceItem->tax_amount);
    }

    public function test_pos_sale_and_ledger_snapshot_the_tax(): void
    {
        $this->enableTax(inclusive: true);
        $this->productA->update(['tax_class' => Tax::CLASS_STANDARD, 'retail_price' => 116]);

        $this->actingAs($this->admin)->post(route('pos.store'), [
            'customer_id' => $this->walkIn->id,
            'status' => 'completed',
            'cart' => [
                ['id' => $this->productA->id, 'qty' => 2, 'price' => 116, 'priceType' => 'retail'],
            ],
            'payments' => [['amount' => 232, 'method' => 'cash']],
        ])->assertRedirect();

        $posSale = PosSale::withoutGlobalScopes()->latest('id')->firstOrFail();
        $posItem = $posSale->items()->firstOrFail();

        $this->assertEquals(32, (float) $posSale->tax_amount);
        $this->assertEquals(232, (float) $posSale->total_amount);
        $this->assertSame(Tax::CLASS_STANDARD, $posItem->tax_class);
        $this->assertEquals(32, (float) $posItem->tax_amount);
        $this->assertEquals(232, (float) $posItem->sub_total);

        $ledger = Sale::withoutGlobalScopes()
            ->where('source_type', PosSale::class)
            ->where('source_id', $posSale->id)
            ->firstOrFail();

        $this->assertEquals(32, (float) $ledger->tax_amount);
        $this->assertEquals(32, (float) $ledger->items()->firstOrFail()->tax_amount);
    }

    public function test_invoice_pdf_and_thermal_receipt_render_with_tax_on(): void
    {
        $this->enableTax(inclusive: true);
        $this->productA->update(['tax_class' => Tax::CLASS_STANDARD, 'retail_price' => 116]);

        $invoice = $this->createInvoice($this->productA->id, 116, 1);

        $this->actingAs($this->admin)
            ->get(route('invoices.export.pdf.single', $invoice))
            ->assertOk();

        $this->actingAs($this->admin)
            ->get(route('invoices.thermal-receipt', $invoice))
            ->assertOk();
    }
}
