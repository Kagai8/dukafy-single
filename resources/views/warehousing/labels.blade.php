@php
    $grid = ['small' => 4, 'medium' => 3, 'large' => 2][$size];
    $gap = $size === 'small' ? '2mm' : '3mm';
    $height = ['small' => '32mm', 'medium' => '45mm', 'large' => '64mm'][$size];
    $barcodeHeight = ['small' => 24, 'medium' => 32, 'large' => 44][$size];
    $padding = $size === 'small' ? '2.5mm' : '4mm';
    $nameSize = ['small' => '9.5px', 'medium' => '11px', 'large' => '14px'][$size];
    $priceSize = ['small' => '13px', 'medium' => '17px', 'large' => '24px'][$size];
    $skuSize = ['small' => '8px', 'medium' => '10px', 'large' => '11px'][$size];
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Product labels — {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</title>
    <style>
        * { box-sizing: border-box; }
        body {
            margin: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background: #f3f4f6;
            color: #111827;
        }
        .toolbar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 12px;
            padding: 16px 20px;
            background: #ffffff;
            border-bottom: 1px solid #e5e7eb;
        }
        .toolbar h1 { margin: 0; font-size: 15px; font-weight: 600; }
        .toolbar p { margin: 2px 0 0; font-size: 12px; color: #6b7280; }
        .toolbar .spacer { flex: 1; }
        .toolbar a, .toolbar button {
            border: 1px solid #d1d5db;
            background: #ffffff;
            color: #111827;
            border-radius: 8px;
            padding: 7px 12px;
            font-size: 12px;
            font-weight: 500;
            text-decoration: none;
            cursor: pointer;
        }
        .toolbar .primary { background: #059669; border-color: #059669; color: #ffffff; }
        .toolbar .active { border-color: #059669; color: #059669; }
        .sheet {
            margin: 20px auto;
            padding: 10mm;
            background: #ffffff;
            width: 210mm;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
        }
        .grid {
            display: grid;
            grid-template-columns: repeat({{ $grid }}, 1fr);
            gap: {{ $gap }};
        }
        .label {
            border: 1px dashed #d1d5db;
            border-radius: 6px;
            padding: {{ $padding }};
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            height: {{ $height }};
            overflow: hidden;
        }
        .name {
            font-size: {{ $nameSize }};
            font-weight: 600;
            line-height: 1.3;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }
        .price {
            font-size: {{ $priceSize }};
            font-weight: 700;
            letter-spacing: -0.01em;
            color: #047857;
        }
        .meta {
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 4px;
        }
        .sku {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: {{ $skuSize }};
            color: #374151;
            letter-spacing: 0.06em;
        }
        .barcode { margin: 2px 0 0; line-height: 0; }
        .barcode svg { display: block; width: 100%; height: auto; }
        .code {
            margin-top: 3px;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 8.5px;
            line-height: 1.15;
            letter-spacing: 0.1em;
            color: #111827;
            text-align: center;
            white-space: nowrap;
        }
        .store {
            font-size: 8px;
            color: #9ca3af;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .empty {
            padding: 60px 20px;
            text-align: center;
            color: #6b7280;
            font-size: 13px;
        }
        @media print {
            body { background: #ffffff; }
            .toolbar { display: none; }
            .sheet {
                margin: 0;
                padding: 0;
                width: auto;
                box-shadow: none;
            }
            @page { size: A4 portrait; margin: 5mm; }
            .label { border-color: #e5e7eb; break-inside: avoid; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <div>
            <h1>Product labels — {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</h1>
            <p>{{ $labels->count() }} label{{ $labels->count() === 1 ? '' : 's' }} · {{ ucfirst($size) }} size</p>
        </div>
        <div class="spacer"></div>
        <a href="?type=products&size=small" class="{{ $size === 'small' ? 'active' : '' }}">Small</a>
        <a href="?type=products&size=medium" class="{{ $size === 'medium' ? 'active' : '' }}">Medium</a>
        <a href="?type=products&size=large" class="{{ $size === 'large' ? 'active' : '' }}">Large</a>
        <button type="button" class="primary" onclick="window.print()">Print</button>
    </div>

    <div class="sheet">
        @if ($labels->isEmpty())
            <div class="empty">No products with stock to label for {{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}.</div>
        @else
            <div class="grid">
                @foreach ($labels as $label)
                    <div class="label">
                        <div class="name">{{ $label['name'] }}</div>
                        @if (! empty($label['barcode']))
                            <div class="barcode">
                                <svg data-barcode="{{ $label['barcode'] }}" data-height="{{ $barcodeHeight }}"></svg>
                                <div class="code">{{ $label['barcode'] }}</div>
                            </div>
                        @endif
                        <div class="meta">
                            <div>
                                <div class="price">KES {{ number_format($label['price'], 2) }}</div>
                                <div class="sku">{{ $label['sku'] ?? 'NO-SKU' }}</div>
                            </div>
                            <div class="store">{{ \App\Models\CompanySetting::active()?->name ?? 'Store' }}</div>
                        </div>
                    </div>
                @endforeach
            </div>
        @endif
    </div>
    @vite('resources/js/barcode-labels.ts')
</body>
</html>
