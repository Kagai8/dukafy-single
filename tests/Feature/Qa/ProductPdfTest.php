<?php

namespace Tests\Feature\Qa;

use App\Models\Discount;
use App\Models\Supplier;
use App\Models\Unit;
use App\Support\OfferPricing;

class ProductPdfTest extends QaTestCase
{
    public function test_single_pdf_shows_barcode_plu_suppliers_and_live_offer(): void
    {
        $this->productA->update(['barcode' => '6001112223334', 'plu' => '4011']);

        $second = Supplier::create([
            'name' => 'QA Supplier Two',
            'slug' => 'qa-supplier-two',
            'is_active' => true,
        ]);
        $this->productA->suppliers()->sync([$this->supplier->id, $second->id]);

        $discount = Discount::create([
            'label' => 'Weekend Sale',
            'type' => 'percent',
            'value' => 10,
            'status' => Discount::STATUS_APPROVED,
            'approved_at' => now(),
            'created_by' => $this->admin->id,
            'starts_at' => now()->subDay(),
            'ends_at' => now()->addDay(),
        ]);
        $discount->products()->attach($this->productA->id);
        OfferPricing::flushCache();

        $product = $this->productA->fresh([
            'category',
            'brand',
            'unit',
            'supplier',
            'suppliers',
        ]);

        $html = view('products.product-single', [
            'product' => $product,
            'company' => null,
            'branch' => $this->warehouse,
            'offer' => OfferPricing::activeOffer((int) $product->id),
        ])->render();

        $this->assertStringContainsString('6001112223334', $html);
        $this->assertStringContainsString('Scale Code (PLU)', $html);
        $this->assertStringContainsString('4011', $html);
        $this->assertStringContainsString('sold by count', $html);
        $this->assertStringContainsString('QA Supplier, QA Supplier Two', $html);
        $this->assertStringContainsString('Offer Price', $html);
        $this->assertStringContainsString('Weekend Sale', $html);
    }

    public function test_measured_unit_is_labelled_in_the_single_pdf(): void
    {
        $kilogram = Unit::create([
            'name' => 'Kilogram',
            'code' => 'KGS',
            'slug' => 'kilogram',
            'sold_by' => Unit::SOLD_BY_MEASURE,
        ]);

        $this->productA->update(['unit_id' => $kilogram->id, 'plu' => '4022']);

        $html = view('products.product-single', [
            'product' => $this->productA->fresh(['category', 'brand', 'unit', 'supplier', 'suppliers']),
            'company' => null,
            'branch' => $this->warehouse,
            'offer' => null,
        ])->render();

        $this->assertStringContainsString('sold by measure', $html);
        $this->assertStringContainsString('4022', $html);
        $this->assertStringNotContainsString('Offer Price', $html);
    }

    public function test_bulk_pdf_shows_barcode_plu_unit_mode_and_offer(): void
    {
        $this->productA->update(['barcode' => '6009998887776', 'plu' => '4033']);

        $discount = Discount::create([
            'label' => 'Bulk Offer',
            'type' => 'fixed',
            'value' => 20,
            'status' => Discount::STATUS_APPROVED,
            'approved_at' => now(),
            'created_by' => $this->admin->id,
            'starts_at' => now()->subDay(),
            'ends_at' => now()->addDay(),
        ]);
        $discount->products()->attach($this->productA->id);
        OfferPricing::flushCache();

        $products = collect([
            $this->productA->fresh(['category', 'brand', 'unit', 'supplier', 'suppliers']),
            $this->productB->fresh(['category', 'brand', 'unit', 'supplier', 'suppliers']),
        ]);

        $html = view('products.products-bulk-pdf', [
            'products' => $products,
            'company' => null,
            'branch' => $this->warehouse,
            'offers' => OfferPricing::activeOffers($products->pluck('id')->all()),
        ])->render();

        $this->assertStringContainsString('Barcode: 6009998887776', $html);
        $this->assertStringContainsString('PLU: 4033', $html);
        $this->assertStringContainsString('Counted', $html);
        $this->assertStringContainsString('Bulk Offer', $html);
        $this->assertStringContainsString('Offer', $html);
        $this->assertStringContainsString('Total Products Cataloged:', $html);
    }
}
