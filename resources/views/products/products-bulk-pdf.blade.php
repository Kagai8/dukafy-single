<x-pdf-layout doc-title="Product Master List" :doc-ref="'PROD-EXP-' . now()->timestamp" :show-meta="true">
    <x-slot:styles>
        .img-cell { text-align: center; width: 40px; }
        .product-thumb { width: 35px; height: 35px; object-fit: contain; border-radius: 3px; border: 1px solid #ddd; background: #fff; }
        .sku-text { font-family: 'Courier New', monospace; font-weight: bold; color: #047857; font-size: 8px; }
        .code-text { font-family: 'Courier New', monospace; color: #555; font-size: 7px; }
        .price-cell { text-align: right; font-family: 'Courier New', monospace; font-size: 9px; white-space: nowrap; }
        .retail-price { font-weight: bold; color: #15803d; }
        .offer-price { font-weight: bold; color: #b45309; }
        .meta-text { font-size: 8px; color: #666; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="4%">#</th>
                <th width="7%">Image</th>
                <th width="22%">Product Identity</th>
                <th width="16%">Classification</th>
                <th width="7%">Unit</th>
                <th width="9%" style="text-align: right">Buying</th>
                <th width="10%" style="text-align: right">Retail</th>
                <th width="8%" style="text-align: right">Whole.</th>
                <th width="8%" style="text-align: right">Special</th>
                <th width="9%" style="text-align: right">Offer</th>
            </tr>
        </thead>
        <tbody>
            @foreach($products as $product)
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>

                    <td class="img-cell">
                        @if($product->main_image && file_exists(public_path('storage/' . $product->main_image)))
                            <img src="{{ public_path('storage/' . $product->main_image) }}" class="product-thumb" alt="Img">
                        @else
                            <div style="width: 35px; height: 35px; background: #eee; color: #999; line-height: 35px; font-size: 8px; border-radius: 3px;">N/A</div>
                        @endif
                    </td>

                    <td>
                        <strong style="color: #1a202c;">{{ $product->name ?? '—' }}</strong><br>
                        <span class="sku-text">SKU: {{ $product->sku ?? '—' }}</span>
                        @if($product->barcode)
                            <br><span class="code-text">Barcode: {{ $product->barcode }}</span>
                        @endif
                        @if($product->plu)
                            <br><span class="code-text">PLU: {{ $product->plu }}</span>
                        @endif
                    </td>

                    <td>
                        <span class="meta-text">Cat:</span> {{ $product->category->name ?? 'N/A' }}<br>
                        <span class="meta-text">Brand:</span> {{ $product->brand->name ?? 'N/A' }}
                    </td>

                    <td align="center">
                        {{ $product->unit->name ?? 'Item' }}
                        @if($product->unit)
                            <br><span class="meta-text">{{ $product->unit->sellsByMeasure() ? 'Measured' : 'Counted' }}</span>
                        @endif
                    </td>

                    <td class="price-cell">
                        {{ number_format($product->buying_price ?? 0, 2) }}
                    </td>
                    <td class="price-cell retail-price">
                        {{ number_format($product->retail_price ?? 0, 2) }}
                    </td>
                    <td class="price-cell">
                        {{ number_format($product->wholesale_price ?? 0, 2) }}
                    </td>
                    <td class="price-cell">
                        {{ number_format($product->special_price ?? 0, 2) }}
                    </td>
                    <td class="price-cell">
                        @php $liveOffer = $offers[$product->id] ?? null; @endphp
                        @if($liveOffer)
                            <span class="offer-price">
                                {{ number_format($liveOffer->unitPriceFor((float) $product->retail_price), 2) }}
                            </span><br>
                            <span class="meta-text">{{ $liveOffer->label }}</span>
                        @else
                            —
                        @endif
                    </td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Products Cataloged:</strong> {{ count($products) }}
    </div>
</x-pdf-layout>
