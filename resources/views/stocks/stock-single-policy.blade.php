<x-pdf-layout doc-title="Inventory Card" :doc-ref="$stock->product->sku" :branch="$stock->branch" :show-meta="true">
    <x-slot:styles>
        .big-stat { font-size: 24px; font-weight: bold; color: #2d3748; }
        .stat-label { font-size: 9px; color: #777; text-transform: uppercase; }
        .status-ok { color: #15803d; font-weight: bold; }
        .status-low { color: #b91c1c; font-weight: bold; }
        .stat-grid { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
        .stat-grid td { border: 1px solid #eee; padding: 15px; vertical-align: top; }
    </x-slot:styles>

    <div class="section-title">Product Identity</div>
    <table class="info-table">
        <tr>
            <th width="25%">Product Name</th>
            <td><strong>{{ $stock->product->name }}</strong></td>
        </tr>
        <tr>
            <th>SKU</th>
            <td style="font-family: monospace;">{{ $stock->product->sku }}</td>
        </tr>
        <tr>
            <th>Location / Branch</th>
            <td>{{ $stock->branch->name }} <span style="color:#777">({{ $stock->branch->code ?? 'N/A' }})</span></td>
        </tr>
    </table>

    <div class="section-title">Inventory Status</div>
    <table class="stat-grid">
        <tr>
            <td width="33%" align="center">
                <div class="stat-label">Current On Hand</div>
                <div class="big-stat">{{ number_format($stock->current_stock) }}</div>
            </td>
            <td width="33%" align="center">
                <div class="stat-label">Stock Status</div>
                <div style="font-size: 16px; margin-top: 5px;">
                    @if($stock->reorder_level > 0 && $stock->current_stock <= $stock->reorder_level)
                        <span class="status-low">LOW STOCK</span>
                    @else
                        <span class="status-ok">ADEQUATE</span>
                    @endif
                </div>
            </td>
            <td width="33%" align="center">
                <div class="stat-label">Last Updated</div>
                <div style="font-size: 14px; font-weight: bold; margin-top: 8px;">
                    {{ $stock->updated_at?->format('d M Y') ?? '—' }}
                </div>
            </td>
        </tr>
    </table>

    <div class="section-title">Reorder Policy</div>
    <table class="info-table">
        <tr>
            <th width="30%">Reorder Level (Threshold)</th>
            <td>
                @if($stock->reorder_level > 0)
                    {{ number_format($stock->reorder_level) }} Units
                @else
                    <span style="color:#999; font-style: italic;">Not Set</span>
                @endif
            </td>
        </tr>
        <tr>
            <th>Restock Quantity</th>
            <td>
                @if($stock->reorder_quantity > 0)
                    {{ number_format($stock->reorder_quantity) }} Units
                @else
                    <span style="color:#999; font-style: italic;">Not Set</span>
                @endif
            </td>
        </tr>
    </table>
</x-pdf-layout>
