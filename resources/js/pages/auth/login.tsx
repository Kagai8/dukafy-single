import AuthenticatedSessionController from '@/actions/App/Http/Controllers/Auth/AuthenticatedSessionController';
import { toast } from '@/components/custom-toast';
import InputError from '@/components/input-error';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAppearance } from '@/hooks/use-appearance';
import { Form, Head } from '@inertiajs/react';
import { AnimatePresence, motion } from 'framer-motion';
import {
    ArrowRight,
    Check,
    Eye,
    EyeOff,
    KeyRound,
    LoaderCircle,
    Moon,
    Sun,
} from 'lucide-react';
import { useState } from 'react';
import { route } from 'ziggy-js';

interface LoginProps {
    status?: string;
    canResetPassword: boolean;
}

const featureRows = [
    'Stock, sales and payments in one view',
    'Invoices, payments and statements',
    'M-Pesa and cash reconciliation',
];

export default function Login({ status, canResetPassword }: LoginProps) {
    const [showPassword, setShowPassword] = useState(false);
    const { appearance, updateAppearance } = useAppearance();
    const isDark = appearance === 'dark';

    return (
        <>
            <Head title="Sign in" />

            <div className="grid min-h-svh bg-background lg:grid-cols-[47fr_53fr]">
                <aside
                    className="relative hidden flex-col overflow-hidden px-10 py-10 text-white lg:flex xl:px-16 xl:py-12"
                    style={{
                        background:
                            'radial-gradient(circle at 50% 78%, rgba(52, 211, 153, 0.22), transparent 55%), linear-gradient(160deg, #07573f 0%, #086247 55%, #064e3b 100%)',
                    }}
                >
                    <div className="pointer-events-none absolute -top-48 -right-40 h-[520px] w-[520px] rounded-full border border-white/[0.06]" />
                    <div className="pointer-events-none absolute -top-20 -right-20 h-[360px] w-[360px] rounded-full border border-white/[0.05]" />
                    <div className="pointer-events-none absolute -bottom-56 left-1/2 h-[640px] w-[640px] -translate-x-1/2 rounded-full border border-white/[0.07]" />
                    <div className="pointer-events-none absolute -bottom-40 left-1/2 h-[460px] w-[460px] -translate-x-1/2 rounded-full border border-white/[0.05]" />

                    <div className="relative flex items-center gap-3">
                        <img
                            src="/brand/dukafy-mark.svg"
                            alt=""
                            className="h-11 w-11 rounded-xl shadow-sm ring-1 ring-white/25"
                        />
                        <span className="text-[26px] font-semibold tracking-tight">
                            Duka-Fy
                        </span>
                    </div>

                    <div className="relative mt-24 max-w-[480px] xl:mt-28">
                        <h1 className="text-[44px] leading-[1.08] font-semibold tracking-[-0.03em] xl:text-[54px]">
                            Run your shop.
                            <br />
                            <span className="text-[#6ee7b7]">
                                See everything.
                            </span>
                        </h1>
                        <p className="mt-5 max-w-[440px] text-[18px] leading-relaxed text-emerald-50/80 xl:text-[19px]">
                            Inventory, sales and money across your shop — in one
                            place.
                        </p>

                        <ul className="mt-8 space-y-4">
                            {featureRows.map((row) => (
                                <li
                                    key={row}
                                    className="flex items-center gap-3.5 text-[16px] text-emerald-50/90"
                                >
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/40">
                                        <Check className="h-4 w-4" />
                                    </span>
                                    {row}
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="relative mt-auto rounded-2xl border border-white/10 bg-white/[0.07] p-6 backdrop-blur-sm">
                        <div className="flex items-start gap-4">
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-200 to-emerald-400 text-sm font-semibold text-emerald-950">
                                AW
                            </span>
                            <div>
                                <p className="text-[15px] leading-relaxed text-emerald-50/90">
                                    “Duka-Fy has transformed how we run our
                                    business. I can check stock, sales and
                                    payments from anywhere.”
                                </p>
                                <p className="mt-3 text-[13px] text-emerald-200/80">
                                    Amina W. — Retail owner, Nairobi
                                </p>
                            </div>
                        </div>
                    </div>
                </aside>

                <main className="relative flex flex-col bg-background">
                    <div className="flex items-center justify-between px-5 pt-5 sm:px-8 lg:justify-end lg:px-10">
                        <div className="flex items-center gap-2.5 lg:hidden">
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
                                D
                            </span>
                            <span className="text-[17px] font-semibold tracking-tight text-foreground">
                                Duka-Fy
                            </span>
                        </div>
                        <button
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
                        <motion.div
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.4, ease: 'easeOut' }}
                            className="w-full max-w-[520px] rounded-xl border border-border bg-card p-6 shadow-[0_24px_70px_-45px_rgba(6,78,59,0.45)] sm:p-9 lg:p-10"
                        >
                            <div className="text-center">
                                <p className="text-[11px] font-semibold tracking-[0.18em] text-primary uppercase">
                                    Welcome back
                                </p>
                                <h2 className="mt-2 text-[28px] font-semibold tracking-tight text-foreground sm:text-[30px]">
                                    Sign in to Duka-Fy
                                </h2>
                                <p className="mt-1.5 text-[14.5px] text-muted-foreground">
                                    Enter your details to continue.
                                </p>
                            </div>

                            <Form
                                {...AuthenticatedSessionController.store.form()}
                                resetOnSuccess={['password']}
                                className="mt-8"
                            >
                                {({ processing, errors }) => (
                                    <>
                                        <div className="space-y-2">
                                            <Label
                                                htmlFor="email"
                                                className="text-[13px] font-medium"
                                            >
                                                Email address
                                            </Label>
                                            <Input
                                                id="email"
                                                type="email"
                                                name="email"
                                                required
                                                autoFocus
                                                tabIndex={1}
                                                autoComplete="email"
                                                placeholder="you@business.co.ke"
                                                className="h-11 rounded-lg border-input bg-card px-3.5 text-[14px] shadow-none"
                                            />
                                            <InputError
                                                message={errors.email}
                                            />
                                        </div>

                                        <div className="mt-5 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <Label
                                                    htmlFor="password"
                                                    className="text-[13px] font-medium"
                                                >
                                                    Password
                                                </Label>
                                                {canResetPassword && (
                                                    <TextLink
                                                        href={route(
                                                            'password.request',
                                                        )}
                                                        className="text-[12.5px] font-medium text-primary hover:underline"
                                                        tabIndex={4}
                                                    >
                                                        Forgot password?
                                                    </TextLink>
                                                )}
                                            </div>
                                            <div className="relative">
                                                <Input
                                                    id="password"
                                                    type={
                                                        showPassword
                                                            ? 'text'
                                                            : 'password'
                                                    }
                                                    name="password"
                                                    required
                                                    tabIndex={2}
                                                    autoComplete="current-password"
                                                    placeholder="••••••••"
                                                    className="h-11 rounded-lg border-input bg-card px-3.5 pr-10 text-[14px] shadow-none"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setShowPassword(
                                                            !showPassword,
                                                        )
                                                    }
                                                    className="absolute inset-y-0 right-3 flex items-center text-muted-foreground hover:text-foreground"
                                                    tabIndex={3}
                                                    aria-label={
                                                        showPassword
                                                            ? 'Hide password'
                                                            : 'Show password'
                                                    }
                                                >
                                                    {showPassword ? (
                                                        <EyeOff className="h-4 w-4" />
                                                    ) : (
                                                        <Eye className="h-4 w-4" />
                                                    )}
                                                </button>
                                            </div>
                                            <InputError
                                                message={errors.password}
                                            />
                                        </div>

                                        <div className="mt-4 flex items-center gap-2">
                                            <Checkbox
                                                id="remember"
                                                name="remember"
                                                tabIndex={5}
                                            />
                                            <Label
                                                htmlFor="remember"
                                                className="text-[13px] font-normal text-foreground"
                                            >
                                                Remember me
                                            </Label>
                                        </div>

                                        <Button
                                            type="submit"
                                            className="mt-6 h-11 w-full rounded-lg text-[14px] font-semibold"
                                            disabled={processing}
                                            tabIndex={6}
                                        >
                                            {processing ? (
                                                <>
                                                    <LoaderCircle className="h-4 w-4 animate-spin" />
                                                    Signing in…
                                                </>
                                            ) : (
                                                <>
                                                    Sign in
                                                    <ArrowRight className="h-4 w-4" />
                                                </>
                                            )}
                                        </Button>
                                    </>
                                )}
                            </Form>

                            <AnimatePresence>
                                {status && (
                                    <motion.p
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="mt-3 text-center text-sm font-medium text-success"
                                    >
                                        {status}
                                    </motion.p>
                                )}
                            </AnimatePresence>

                            <div className="my-6 flex items-center gap-3">
                                <span className="h-px flex-1 bg-border" />
                                <span className="text-[12px] text-muted-foreground">
                                    or
                                </span>
                                <span className="h-px flex-1 bg-border" />
                            </div>

                            <button
                                type="button"
                                onClick={() =>
                                    toast.info(
                                        'Passkey sign-in is coming soon.',
                                    )
                                }
                                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground transition-colors hover:bg-muted"
                            >
                                <KeyRound className="h-4 w-4" />
                                Sign in with a passkey
                            </button>
                        </motion.div>

                        <div className="mt-6 space-y-1 text-center">
                            <p className="text-[13px] text-muted-foreground">
                                Need access? Contact your administrator.
                            </p>
                            <p className="text-[11.5px] text-muted-foreground/70">
                                Duka-Fy v1.0
                            </p>
                        </div>
                    </div>
                </main>
            </div>
        </>
    );
}
