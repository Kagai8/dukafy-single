<x-pdf-layout doc-title="Product Profile" :doc-ref="$product->sku" :branch="$branch" :show-meta="true">
    <x-slot:styles>
        .identity-layout { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
        .identity-layout td { vertical-align: top; }

        .main-image-container {
            border: 1px solid #ddd;
            padding: 5px;
            background: #fff;
            text-align: center;
            border-radius: 4px;
        }
        .main-image { width: 120px; height: 120px; object-fit: contain; }

        .sku-badge {
            font-family: 'Courier New', monospace;
            font-weight: bold;
            color: #047857;
            font-size: 11px;
            background: #ecfdf5;
            padding: 2px 6px;
            border-radius: 4px;
        }

        .pricing-table th { background-color: #047857; color: #fff; }
        .price-val { font-family: 'Courier New', monospace; font-weight: bold; text-align: right; }
        .price-retail { color: #15803d; font-size: 11px; }

        .gallery-container {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            padding: 10px;
            border-radius: 4px;
        }
        .gallery-thumb {
            width: 60px;
            height: 60px;
            object-fit: cover;
            border: 1px solid #ccc;
            margin-right: 8px;
            margin-bottom: 5px;
            border-radius: 3px;
            background: #fff;
            display: inline-block; /* Essential for DomPDF */
        }
    </x-slot:styles>

    <table class="identity-layout">
        <tr>
            <td width="65%" style="padding-right: 15px;">
                <div class="section-title" style="margin-top: 0;">Product Identity</div>
                <table class="info-table">
                    <tr>
                        <th>Product Name</th>
                        <td style="font-size: 12px; font-weight: bold;">{{ $product->name }}</td>
                    </tr>
                    <tr>
                        <th>SKU</th>
                        <td><span class="sku-badge">{{ $product->sku ?? '—' }}</span></td>
                    </tr>
                    <tr>
                        <th>Barcode</th>
                        <td>
                            @if ($product->barcode)
                                @php $barcodeImg = \App\Support\Code128::png($product->barcode); @endphp
                                <div style="font-family: monospace; font-size: 9px; margin-bottom: 3px;">{{ $product->barcode }}</div>
                                @if ($barcodeImg)
                                    <img src="{{ $barcodeImg }}" alt="Barcode {{ $product->barcode }}" style="height: 44px;">
                                @endif
                            @else
                                —
                            @endif
                        </td>
                    </tr>
                    <tr>
                        <th>Active Status</th>
                        <td>
                            <strong>{{ $product->is_active ? 'Active' : 'Inactive' }}</strong>
                            / Purchasable: {{ $product->is_purchasable ? 'Yes' : 'No' }}
                        </td>
                    </tr>
                </table>
            </td>

            <td width="35%">
                <div class="section-title" style="margin-top: 0; text-align: center;">Primary Image</div>
                <div class="main-image-container">
                    @if($product->main_image && file_exists(public_path('storage/' . $product->main_image)))
                        <img src="{{ public_path('storage/' . $product->main_image) }}" class="main-image">
                    @else
                        <div style="height: 120px; line-height: 120px; color: #999;">No Image</div>
                    @endif
                </div>
            </td>
        </tr>
    </table>

    <div class="section-title">Classification &amp; Logistics</div>
    <table class="info-table">
        <tr>
            <th width="15%">Category</th>
            <td width="35%">{{ $product->category->name ?? 'N/A' }}</td>
            <th width="15%">Brand</th>
            <td width="35%">{{ $product->brand->name ?? 'N/A' }}</td>
        </tr>
        <tr>
            <th>Unit</th>
            <td>
                {{ $product->unit->name ?? 'N/A' }}
                @if($product->unit)
                    <span style="font-size: 8px; color: #666;">
                        ({{ $product->unit->sellsByMeasure() ? 'sold by measure' : 'sold by count' }})
                    </span>
                @endif
            </td>
            <th>Scale Code (PLU)</th>
            <td>{{ $product->plu ?: '—' }}</td>
        </tr>
        <tr>
            <th>Supplier</th>
            <td colspan="3">
                @php
                    $supplierNames = $product->suppliers->pluck('name')->filter()->values();
                    if ($supplierNames->isEmpty() && $product->supplier) {
                        $supplierNames = collect([$product->supplier->name]);
                    }
                @endphp
                {{ $supplierNames->isNotEmpty() ? $supplierNames->implode(', ') : 'N/A' }}
            </td>
        </tr>
        <tr>
            <th>Weight</th>
            <td>{{ number_format($product->weight ?? 0, 2) }} kg</td>
            <th>Colors</th>
            <td>
                @if(!empty($product->colors))
                    {{ implode(', ', $product->colors) }}
                @else
                    —
                @endif
            </td>
        </tr>
    </table>

    <div class="section-title">Pricing Matrix</div>
    <table class="info-table pricing-table">
        <thead>
            <tr>
                <th>Price Tier</th>
                <th style="text-align: right;">Amount (KSH)</th>
                <th>Description</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td>Buying Price</td>
                <td class="price-val">{{ number_format($product->buying_price ?? 0, 2) }}</td>
                <td><i>Cost to Business</i></td>
            </tr>
            <tr>
                <td><strong>Retail Price</strong></td>
                <td class="price-val price-retail">{{ number_format($product->retail_price ?? 0, 2) }}</td>
                <td>Standard Selling Price</td>
            </tr>
            @if($offer)
                <tr>
                    <td><strong>Offer Price</strong></td>
                    <td class="price-val" style="color: #b45309;">
                        {{ number_format($offer->unitPriceFor((float) $product->retail_price), 2) }}
                    </td>
                    <td>
                        {{ $offer->label }}
                        (saves {{ number_format($offer->savingsFor((float) $product->retail_price), 2) }})
                    </td>
                </tr>
            @endif
            <tr>
                <td>Wholesale Price</td>
                <td class="price-val">{{ number_format($product->wholesale_price ?? 0, 2) }}</td>
                <td>Bulk Purchase Price</td>
            </tr>
            <tr>
                <td>Special Price</td>
                <td class="price-val" style="color: #047857;">{{ number_format($product->special_price ?? 0, 2) }}</td>
                <td>Promotional Price</td>
            </tr>
        </tbody>
    </table>

    <div class="section-title">Additional Media</div>
    <div class="gallery-container">
        @php
            // Safely handle multi_images whether array or JSON string
            $galleryImages = $product->multi_images;
            if (is_string($galleryImages)) {
                $galleryImages = json_decode($galleryImages, true);
            }
            $hasImages = false;
        @endphp

        @if(is_array($galleryImages) && count($galleryImages) > 0)
            @foreach($galleryImages as $galleryPath)
                @if(file_exists(public_path('storage/' . $galleryPath)))
                    @php $hasImages = true; @endphp
                    <img src="{{ public_path('storage/' . $galleryPath) }}" class="gallery-thumb">
                @endif
            @endforeach
        @endif

        @if(!$hasImages)
            <div style="text-align: center; color: #777; font-style: italic; padding: 10px;">
                No additional images found in gallery.
            </div>
        @endif
    </div>

    <div class="section-title">System Data</div>
    <table class="info-table">
        <tr>
            <th width="20%">Registered On</th>
            <td>{{ $product->created_at ? $product->created_at->format('d F Y, H:i A') : '—' }}</td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $product->updated_at ? $product->updated_at->format('d F Y, H:i A') : '—' }}</td>
        </tr>
        <tr>
            <th>Description</th>
            <td>{{ $product->description ?? 'No detailed description available.' }}</td>
        </tr>
    </table>
</x-pdf-layout>
