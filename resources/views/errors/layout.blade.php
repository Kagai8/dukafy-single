<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title') · {{ config('app.name', 'Duka-Fy') }}</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon.png" sizes="512x512" type="image/png">
    <style>
        :root {
            color-scheme: light;
            --primary: #047857;
            --primary-dark: #065f46;
            --foreground: #10231a;
            --muted: #64716a;
            --border: #e4eae6;
            --canvas: #f7f9f7;
            --card: #ffffff;
        }

        @media (prefers-color-scheme: dark) {
            :root {
                color-scheme: dark;
                --primary: #34d399;
                --primary-dark: #6ee7b7;
                --foreground: #e7f0ea;
                --muted: #93a79c;
                --border: #21352b;
                --canvas: #0b1411;
                --card: #101d17;
            }

            body {
                background:
                    radial-gradient(60rem 40rem at 110% -10%, rgba(52, 211, 153, 0.08) 0%, transparent 60%),
                    radial-gradient(40rem 30rem at -10% 110%, rgba(52, 211, 153, 0.05) 0%, transparent 55%),
                    var(--canvas);
            }

            .code { background: rgba(52, 211, 153, 0.12); }
            .btn-primary { color: #04241a; }
            .btn-primary:hover { background: #6ee7b7; }
            .btn-ghost { background: #101d17; }
            .btn-ghost:hover { border-color: #2f4a3c; }
            .footnote { color: #73877c; }
        }

        * { box-sizing: border-box; }

        body {
            margin: 0;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
            background:
                radial-gradient(60rem 40rem at 110% -10%, #d7f0e4 0%, transparent 60%),
                radial-gradient(40rem 30rem at -10% 110%, #e6f4ec 0%, transparent 55%),
                var(--canvas);
            font-family: "Instrument Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: var(--foreground);
            -webkit-font-smoothing: antialiased;
        }

        .shell { width: 100%; max-width: 460px; }

        .brand {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            margin-bottom: 20px;
        }

        .brand-mark {
            width: 40px;
            height: 40px;
            border-radius: 12px;
            display: block;
            box-shadow: 0 8px 20px -8px rgba(4, 120, 87, 0.45);
        }

        .brand-name {
            font-size: 19px;
            font-weight: 600;
            letter-spacing: -0.01em;
        }

        .card {
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: 20px;
            padding: 40px 32px 32px;
            text-align: center;
            box-shadow: 0 24px 60px -40px rgba(16, 35, 26, 0.35);
        }

        .code {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 88px;
            padding: 6px 16px;
            border-radius: 999px;
            background: #ecfdf5;
            color: var(--primary-dark);
            font-size: 13px;
            font-weight: 700;
            letter-spacing: 0.14em;
        }

        h1 {
            margin: 18px 0 8px;
            font-size: 24px;
            line-height: 1.25;
            letter-spacing: -0.02em;
        }

        p {
            margin: 0;
            font-size: 14px;
            line-height: 1.6;
            color: var(--muted);
        }

        .actions {
            display: flex;
            flex-direction: column;
            gap: 10px;
            margin-top: 28px;
        }

        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            height: 42px;
            padding: 0 20px;
            border-radius: 11px;
            font-size: 13.5px;
            font-weight: 600;
            text-decoration: none;
            transition: background-color 0.15s ease, border-color 0.15s ease;
        }

        .btn-primary {
            background: var(--primary);
            color: #fff;
        }

        .btn-primary:hover { background: var(--primary-dark); }

        .btn-ghost {
            border: 1px solid var(--border);
            color: var(--foreground);
            background: #fff;
        }

        .btn-ghost:hover { border-color: #c7d6cc; }

        .footnote {
            margin-top: 18px;
            font-size: 11.5px;
            color: #8a968f;
        }

        @media (min-width: 480px) {
            .actions { flex-direction: row; }
            .btn { flex: 1; }
        }
    </style>
</head>
<body>
    <div class="shell">
        <div class="brand">
            <img class="brand-mark" src="/brand/dukafy-mark.svg" alt="">
            <span class="brand-name">{{ config('app.name', 'Duka-Fy') }}</span>
        </div>

        <main class="card">
            <span class="code">@yield('code')</span>
            <h1>@yield('title')</h1>
            <p>@yield('message')</p>

            <div class="actions">
                <a class="btn btn-primary" href="{{ url('/dashboard') }}">Back to dashboard</a>
                <a class="btn btn-ghost" href="{{ url('/') }}">Go to home</a>
            </div>

            <p class="footnote">@yield('hint', 'If this keeps happening, contact your administrator.')</p>
        </main>
    </div>
</body>
</html>
