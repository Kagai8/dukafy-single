<x-pdf-layout doc-title="Inventory Report" :doc-ref="'INV-EXP-' . now()->timestamp" :show-meta="true">
    <x-slot:styles>
        .sku-cell { font-family: monospace; font-weight: bold; color: #2d3748; }
        .status-low { color: #b91c1c; font-weight: bold; font-size: 8px; }
        .status-ok { color: #15803d; font-weight: bold; font-size: 8px; }
        .row-low-stock td { background-color: #fef2f2; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="5%">#</th>
                <th width="15%">Branch</th>
                <th width="30%">Product</th>
                <th width="15%">SKU</th>
                <th width="10%" style="text-align: right;">On Hand</th>
                <th width="10%" style="text-align: right;">Reorder Lvl</th>
                <th width="15%">Status</th>
            </tr>
        </thead>
        <tbody>
            @foreach($stocks as $s)
                @php
                    $isLow = $s->reorder_level > 0 && $s->current_stock <= $s->reorder_level;
                @endphp
                <tr class="{{ $isLow ? 'row-low-stock' : '' }}">
                    <td align="center">{{ $loop->iteration }}</td>
                    <td>{{ $s->branch->name ?? '—' }}</td>
                    <td><strong>{{ $s->product->name ?? '—' }}</strong></td>
                    <td class="sku-cell">{{ $s->product->sku ?? '—' }}</td>

                    <td align="right" style="font-weight: bold;">
                        {{ number_format($s->current_stock) }}
                    </td>

                    <td align="right" style="color: #666;">
                        {{ $s->reorder_level > 0 ? number_format($s->reorder_level) : '-' }}
                    </td>

                    <td>
                        @if($isLow)
                            <span class="status-low">LOW STOCK</span>
                        @else
                            <span class="status-ok">GOOD</span>
                        @endif
                    </td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 20px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Items Listed:</strong> {{ count($stocks) }} &nbsp;|&nbsp;
        <strong>Total Volume:</strong> {{ number_format($stocks->sum('current_stock')) }} Units
    </div>
</x-pdf-layout>
