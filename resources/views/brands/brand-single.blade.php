<x-pdf-layout doc-title="Brand Details" :doc-ref="'BRD-' . str_pad($brand->id, 4, '0', STR_PAD_LEFT)">
    <x-slot:styles>
        .logo-frame { text-align: center; margin: 4px 0 16px 0; }
        .logo-frame img { max-width: 110px; max-height: 110px; border: 1px solid #e2e8f0; border-radius: 4px; padding: 4px; }
        .no-logo { color: #999; font-style: italic; font-size: 9px; }
    </x-slot:styles>

    @php
        $brandLogo = null;
        if ($brand->logo) {
            foreach ([storage_path('app/public/' . $brand->logo), public_path('storage/' . $brand->logo)] as $path) {
                if (is_file($path)) { $brandLogo = $path; break; }
            }
        }
    @endphp

    <div class="logo-frame">
        @if($brandLogo)
            <img src="{{ $brandLogo }}" alt="{{ $brand->name }}">
        @else
            <div class="no-logo">No logo uploaded</div>
        @endif
    </div>

    <div class="section-title">Brand Identity</div>
    <table class="info-table">
        <tr>
            <th>System ID</th>
            <td>#{{ $brand->id }}</td>
        </tr>
        <tr>
            <th>Name</th>
            <td style="font-size: 12px; font-weight: bold;">{{ $brand->name }}</td>
        </tr>
        <tr>
            <th>Slug</th>
            <td class="code-highlight">{{ $brand->slug ?? '—' }}</td>
        </tr>
        <tr>
            <th>Description</th>
            <td>{!! nl2br(e($brand->description ?? 'No description provided')) !!}</td>
        </tr>
    </table>

    <div class="section-title">System History</div>
    <table class="info-table">
        <tr>
            <th>Created On</th>
            <td>{{ $brand->created_at ? $brand->created_at->format('d F Y') : '—' }}</td>
        </tr>
        <tr>
            <th>Last Updated</th>
            <td>{{ $brand->updated_at ? $brand->updated_at->format('d F Y') : '—' }}</td>
        </tr>
    </table>
</x-pdf-layout>
