@php
    $footerNote = $footerNote ?? 'CONFIDENTIAL DOCUMENT';
@endphp

<footer>
    <table width="100%">
        <tr>
            <td align="left" width="38%">
                Generated via {{ config('branding.developer_name') }}<br>
                {{ config('branding.developer_email') }} | {{ config('branding.developer_phone') }}
            </td>
            <td align="center" width="34%">{{ $footerNote }}</td>
            <td align="right" width="28%"><span class="page-number"></span></td>
        </tr>
    </table>
</footer>
