<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Card payment · {{ config('branding.name', config('app.name')) }}</title>
    <style>
        :root { color-scheme: light; }
        * { box-sizing: border-box; }
        body {
            margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
            font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
            background: #f6f7f5; color: #1b1f1c; padding: 24px;
        }
        .card {
            width: 100%; max-width: 420px; background: #fff; border: 1px solid #e4e6e2;
            border-radius: 18px; padding: 32px 28px; text-align: center;
            box-shadow: 0 18px 45px rgba(15, 40, 25, .08);
        }
        .mark {
            width: 56px; height: 56px; border-radius: 50%; margin: 0 auto 18px;
            display: flex; align-items: center; justify-content: center; font-size: 26px;
        }
        .ok { background: #e7f4ec; color: #177a3d; }
        .wait { background: #fdf3dd; color: #92620b; }
        .bad { background: #fbe9e9; color: #a12626; }
        h1 { font-size: 19px; margin: 0 0 8px; }
        p { margin: 0; font-size: 14px; line-height: 1.55; color: #5b625c; }
        .ref { margin-top: 18px; font-size: 12px; letter-spacing: .04em; color: #8a918b; }
    </style>
</head>
<body>
    @php
        $state = match ($status) {
            'completed' => ['ok', '✓', 'Payment received', 'The card payment went through. You can close this window and continue at the till.'],
            'failed' => ['bad', '!', 'Payment not completed', $message ?: 'Pesapal did not complete this payment. Ask the cashier to try again.'],
            default => ['wait', '…', 'Waiting for confirmation', 'Pesapal is still processing this payment. Keep this window open for a moment, then check the till.'],
        };
    @endphp
    <div class="card">
        <div class="mark {{ $state[0] }}">{{ $state[1] }}</div>
        <h1>{{ $state[2] }}</h1>
        <p>{{ $state[3] }}</p>
        @if ($reference)
            <div class="ref">Reference {{ $reference }}</div>
        @endif
    </div>
</body>
</html>
