@php
    $grid = ['small' => 4, 'medium' => 3, 'large' => 2][$size];
    $gap = $size === 'small' ? '2mm' : '3mm';
    $height = ['small' => '36mm', 'medium' => '48mm', 'large' => '66mm'][$size];
    $barcodeHeight = ['small' => 24, 'medium' => 32, 'large' => 44][$size];
    $padding = $size === 'small' ? '2.5mm' : '4mm';
    $nameSize = ['small' => '9.5px', 'medium' => '11px', 'large' => '14px'][$size];
    $priceSize = ['small' => '13px', 'medium' => '17px', 'large' => '24px'][$size];
    $metaSize = ['small' => '8px', 'medium' => '10px', 'large' => '11px'][$size];
    $idList = request()->input('ids', []);
    $weightList = request()->input('weights', []);
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Scale labels</title>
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
        .notice {
            margin: 16px auto 0;
            max-width: 190mm;
            padding: 10px 14px;
            border: 1px solid #fcd34d;
            background: #fffbeb;
            color: #92400e;
            border-radius: 8px;
            font-size: 12px;
        }
        .notice ul { margin: 6px 0 0; padding-left: 18px; }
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
        .weight {
            font-size: {{ $metaSize }};
            font-weight: 600;
            color: #047857;
            letter-spacing: 0.04em;
            text-transform: uppercase;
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
        .meta-line {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: {{ $metaSize }};
            color: #374151;
            letter-spacing: 0.04em;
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
        .empty {
            padding: 60px 20px;
            text-align: center;
            color: #6b7280;
            font-size: 13px;
        }
        @media print {
            body { background: #ffffff; }
            .toolbar, .notice { display: none; }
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
            <h1>Scale labels</h1>
            <p>
                {{ $labels ? count($labels) : 0 }} label{{ count($labels) === 1 ? '' : 's' }} · {{ ucfirst($size) }} size ·
                barcode = PLU + {{ $mode === 'price' ? 'total price' : 'weight' }}
                @if ($mode === 'price' && $minimum_charge > 0)
                    · minimum charge KES {{ number_format($minimum_charge, 2) }}
                @endif
            </p>
        </div>
        <div class="spacer"></div>
        <a href="?{{ http_build_query(['ids' => $idList, 'weights' => $weightList, 'size' => 'small']) }}" class="{{ $size === 'small' ? 'active' : '' }}">Small</a>
        <a href="?{{ http_build_query(['ids' => $idList, 'weights' => $weightList, 'size' => 'medium']) }}" class="{{ $size === 'medium' ? 'active' : '' }}">Medium</a>
        <a href="?{{ http_build_query(['ids' => $idList, 'weights' => $weightList, 'size' => 'large']) }}" class="{{ $size === 'large' ? 'active' : '' }}">Large</a>
        <button type="button" class="primary" onclick="window.print()">Print</button>
    </div>

    @if (! empty($skipped))
        <div class="notice">
            <strong>Some products were left out:</strong>
            <ul>
                @foreach ($skipped as $reason)
                    <li>{{ $reason }}</li>
                @endforeach
            </ul>
        </div>
    @endif

    <div class="sheet">
        @if (empty($labels))
            <div class="empty">Select measured products on the catalogue page, enter a portion, and print their scale labels.</div>
        @else
            <div class="grid">
                @foreach ($labels as $label)
                    <div class="label">
                        <div>
                            <div class="name">{{ $label['name'] }}</div>
                            <div class="weight">
                                {{ $label['quantity_label'] }} · PLU {{ $label['plu'] }}
                                @if (! empty($label['minimum_applied']))
                                    · min charge
                                @endif
                            </div>
                        </div>
                        <div class="barcode">
                            <svg data-barcode="{{ $label['code'] }}" data-height="{{ $barcodeHeight }}"></svg>
                            <div class="code">{{ $label['code'] }}</div>
                        </div>
                        <div class="meta">
                            <div>
                                <div class="price">KES {{ number_format($label['price'], 2) }}</div>
                                <div class="meta-line">KES {{ number_format($label['unit_price'], 2) }}/{{ $label['unit_name'] }} · {{ $label['sku'] ?? 'NO-SKU' }}</div>
                            </div>
                        </div>
                    </div>
                @endforeach
            </div>
        @endif
    </div>
    @vite('resources/js/barcode-labels.ts')
</body>
</html>
