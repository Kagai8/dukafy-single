<x-pdf-layout doc-title="Brands Master List" :doc-ref="'BRD-EXP-' . now()->timestamp">
    <x-slot:styles>
        .logo-thumb { width: 38px; height: 38px; border: 1px solid #e2e8f0; border-radius: 3px; }
    </x-slot:styles>

    <table class="data-table">
        <thead>
            <tr>
                <th width="6%">#</th>
                <th width="12%">Logo</th>
                <th width="20%">Name</th>
                <th width="15%">Slug</th>
                <th width="32%">Description</th>
                <th width="15%">Created Date</th>
            </tr>
        </thead>
        <tbody>
            @foreach($brands as $brand)
                @php
                    $brandLogo = null;
                    if ($brand->logo) {
                        foreach ([storage_path('app/public/' . $brand->logo), public_path('storage/' . $brand->logo)] as $path) {
                            if (is_file($path)) { $brandLogo = $path; break; }
                        }
                    }
                @endphp
                <tr>
                    <td align="center">{{ $loop->iteration }}</td>
                    <td>
                        @if($brandLogo)
                            <img class="logo-thumb" src="{{ $brandLogo }}" alt="{{ $brand->name }}">
                        @else
                            <span style="color:#999; font-style:italic;">No logo</span>
                        @endif
                    </td>
                    <td class="font-bold">{{ $brand->name ?? '—' }}</td>
                    <td class="code-cell">{{ $brand->slug ?? '—' }}</td>
                    <td>{{ $brand->description ?: 'No description provided' }}</td>
                    <td>{{ $brand->created_at ? $brand->created_at->format('d M Y') : '—' }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <div style="margin-top: 18px; text-align: right; font-size: 9px; color: #777; border-top: 1px dashed #047857; padding-top: 5px;">
        <strong>Total Brands Listed:</strong> {{ count($brands) }}
    </div>
</x-pdf-layout>
