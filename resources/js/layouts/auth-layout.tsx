import { useAppearance } from '@/hooks/use-appearance';
import { home } from '@/routes';
import { Link } from '@inertiajs/react';
import { Check, LockKeyhole, Moon, Sun } from 'lucide-react';
import { type PropsWithChildren } from 'react';

interface AuthLayoutProps {
    title: string;
    description: string;
}

const featureRows = [
    'Stock, sales and payments in one view',
    'Receipts and invoices ready to print',
    'Role-based access for your whole team',
];

export default function AuthLayout({
    children,
    title,
    description,
}: PropsWithChildren<AuthLayoutProps>) {
    const { appearance, updateAppearance } = useAppearance();
    const isDark = appearance === 'dark';

    return (
        <div className="grid min-h-svh bg-background lg:grid-cols-[44fr_56fr]">
            <aside
                className="relative hidden flex-col overflow-hidden px-10 py-10 text-white lg:flex xl:px-14 xl:py-12"
                style={{
                    background:
                        'radial-gradient(circle at 50% 78%, rgba(52, 211, 153, 0.22), transparent 55%), linear-gradient(160deg, #07573f 0%, #086247 55%, #064e3b 100%)',
                }}
            >
                <div className="pointer-events-none absolute -top-48 -right-40 h-[520px] w-[520px] rounded-full border border-white/[0.06]" />
                <div className="pointer-events-none absolute -top-20 -right-20 h-[360px] w-[360px] rounded-full border border-white/[0.05]" />
                <div className="pointer-events-none absolute -bottom-56 left-1/2 h-[640px] w-[640px] -translate-x-1/2 rounded-full border border-white/[0.07]" />

                <Link
                    href={home()}
                    className="relative flex items-center gap-3"
                >
                    <img
                        src="/brand/dukafy-mark.svg"
                        alt=""
                        className="h-11 w-11 rounded-xl shadow-sm ring-1 ring-white/25"
                    />
                    <span className="text-[26px] font-semibold tracking-tight">
                        Duka-Fy
                    </span>
                </Link>

                <div className="relative mt-20 max-w-[440px] xl:mt-24">
                    <h1 className="text-[40px] leading-[1.1] font-semibold tracking-[-0.03em] xl:text-[46px]">
                        Your shop,
                        <br />
                        <span className="text-[#6ee7b7]">under control.</span>
                    </h1>
                    <p className="mt-5 max-w-[400px] text-[17px] leading-relaxed text-emerald-50/80">
                        Every till, sale and shilling accounted for — without
                        the paperwork.
                    </p>

                    <ul className="mt-8 space-y-4">
                        {featureRows.map((row) => (
                            <li
                                key={row}
                                className="flex items-center gap-3.5 text-[15px] text-emerald-50/90"
                            >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/40">
                                    <Check className="h-3.5 w-3.5" />
                                </span>
                                {row}
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="relative mt-auto flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.07] px-5 py-4 backdrop-blur-sm">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">
                        <LockKeyhole className="h-4 w-4" />
                    </span>
                    <p className="text-[13px] leading-relaxed text-emerald-50/80">
                        Secure by default — role-based permissions and audited
                        money trails.
                    </p>
                </div>
            </aside>

            <main className="relative flex flex-col bg-background">
                <div className="flex items-center justify-between px-5 pt-5 sm:px-8 lg:justify-end lg:px-10">
                    <Link
                        href={home()}
                        className="flex items-center gap-2.5 lg:hidden"
                    >
                        <img
                            src="/brand/dukafy-mark.svg"
                            alt=""
                            className="h-9 w-9 rounded-lg"
                        />
                        <span className="text-[17px] font-semibold tracking-tight text-foreground">
                            Duka-Fy
                        </span>
                    </Link>
                    <button
                        type="button"
                        onClick={() =>
                            updateAppearance(isDark ? 'light' : 'dark')
                        }
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        aria-label={
                            isDark
                                ? 'Switch to light mode'
                                : 'Switch to dark mode'
                        }
                    >
                        {isDark ? (
                            <Sun className="h-[18px] w-[18px]" />
                        ) : (
                            <Moon className="h-[18px] w-[18px]" />
                        )}
                    </button>
                </div>

                <div className="flex flex-1 flex-col items-center justify-center px-5 py-8 sm:px-8">
                    <div className="w-full max-w-[440px] rounded-xl border border-border bg-card p-6 shadow-[0_24px_70px_-45px_rgba(6,78,59,0.45)] sm:p-8">
                        <p className="text-[11px] font-semibold tracking-[0.18em] text-primary uppercase">
                            Duka-Fy account
                        </p>
                        <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-tight text-foreground">
                            {title}
                        </h1>
                        <p className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">
                            {description}
                        </p>

                        <div className="mt-7 [&_input]:h-11 [&_input]:rounded-lg [&_input]:text-[14px] [&_label]:text-[13px] [&_label]:font-medium">
                            {children}
                        </div>
                    </div>

                    <p className="mt-6 text-[11.5px] text-muted-foreground/70">
                        Duka-Fy v1.0
                    </p>
                </div>
            </main>
        </div>
    );
}
