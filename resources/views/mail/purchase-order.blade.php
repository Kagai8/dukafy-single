<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Purchase order {{ $purchaseOrder->po_number }}</title>
</head>
<body style="margin:0; padding:0; background:#f4f5f7; font-family:-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; color:#1f2937;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7; padding:24px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px; background:#ffffff; border-radius:10px; border:1px solid #e5e7eb;">
                    <tr>
                        <td style="padding:24px 28px; border-bottom:1px solid #e5e7eb;">
                            <p style="margin:0; font-size:13px; letter-spacing:0.08em; text-transform:uppercase; color:#6b7280;">Purchase order</p>
                            <h1 style="margin:4px 0 0; font-size:22px; font-weight:700; color:#111827;">{{ $purchaseOrder->po_number }}</h1>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:24px 28px;">
                            <p style="margin:0 0 14px; font-size:14px; line-height:1.6;">
                                Hello {{ $purchaseOrder->supplier?->name ?? 'there' }},
                            </p>
                            <p style="margin:0 0 18px; font-size:14px; line-height:1.6;">
                                {{ $company?->name ?? 'We' }} would like to place the order summarised below.
                                The full purchase order is attached as a PDF.
                            </p>

                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb; border-radius:8px; overflow:hidden;">
                                <tr>
                                    <td style="padding:10px 14px; background:#f9fafb; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:#6b7280; width:34%;">Supplier</td>
                                    <td style="padding:10px 14px; font-size:13px; font-weight:600;">{{ $purchaseOrder->supplier?->name ?? '—' }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; background:#f9fafb; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:#6b7280;">Deliver to</td>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; font-size:13px;">
                                        {{ \App\Models\CompanySetting::active()?->name ?? '—' }}
                                        @if (\App\Models\CompanySetting::active()?->address)
                                            <br>
                                            <span style="font-size:12px; line-height:1.5; color:#6b7280;">{!! nl2br(e(\App\Models\CompanySetting::active()?->address)) !!}</span>
                                        @endif
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; background:#f9fafb; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:#6b7280;">Order date</td>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; font-size:13px;">{{ $purchaseOrder->order_date?->format('d M Y') ?? '—' }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; background:#f9fafb; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:#6b7280;">Expected delivery</td>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; font-size:13px;">{{ $purchaseOrder->expected_delivery_date?->format('d M Y') ?? 'Not set' }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; background:#f9fafb; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:#6b7280;">Items</td>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; font-size:13px;">{{ $purchaseOrder->items->count() }}</td>
                                </tr>
                                <tr>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; background:#f9fafb; font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:#6b7280;">Total</td>
                                    <td style="padding:10px 14px; border-top:1px solid #e5e7eb; font-size:14px; font-weight:700;">KSh {{ number_format((float) $purchaseOrder->total_amount, 2) }}</td>
                                </tr>
                            </table>

                            @if ($purchaseOrder->notes)
                                <p style="margin:18px 0 0; padding:12px 14px; background:#f9fafb; border-radius:8px; font-size:13px; line-height:1.6; color:#4b5563;">
                                    {{ $purchaseOrder->notes }}
                                </p>
                            @endif

                            <p style="margin:20px 0 0; font-size:14px; line-height:1.6;">
                                Please confirm receipt and availability by replying to this email.
                            </p>
                            <p style="margin:16px 0 0; font-size:14px; line-height:1.6;">
                                Kind regards,<br>
                                {{ $company?->name ?? config('app.name') }}
                            </p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:16px 28px; border-top:1px solid #e5e7eb; font-size:11px; line-height:1.6; color:#9ca3af;">
                            {{ $company?->name ?? config('app.name') }}
                            @if ($company?->phone) · {{ $company->phone }} @endif
                            @if ($company?->email) · {{ $company->email }} @endif
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
