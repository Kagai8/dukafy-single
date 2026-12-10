import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Link, useForm } from '@inertiajs/react';
import { ArrowLeft, Store as BranchIcon, Loader2 } from 'lucide-react';
import React from 'react';
import { route } from 'ziggy-js';

export default function OpenRegisterModal({ show }: { show: boolean }) {
    const { data, setData, post, processing, errors } = useForm({
        opening_cash: '0',
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        post(route('pos.open'));
    };

    if (!show) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-[420px] overflow-hidden rounded-xl border border-border bg-card shadow-2xl duration-200 animate-in zoom-in-95">
                <div className="border-b border-border px-6 py-6 text-center">
                    <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <BranchIcon size={22} />
                    </span>
                    <h2 className="text-[19px] font-semibold tracking-tight">
                        Open register
                    </h2>
                    <p className="mt-1 text-[12px] text-muted-foreground">
                        Start a shift to begin accepting sales.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 p-6">
                    <div className="space-y-1.5">
                        <label className="text-[12px] font-semibold">
                            Opening cash float
                        </label>
                        <div className="relative">
                            <span className="absolute top-3.5 left-3 text-[12px] font-medium text-muted-foreground">
                                KSh
                            </span>
                            <Input
                                type="number"
                                min="0"
                                value={data.opening_cash}
                                onChange={(e) =>
                                    setData('opening_cash', e.target.value)
                                }
                                className="h-11 rounded-lg border-border pl-11 text-[15px] font-semibold tabular"
                                placeholder="0"
                                autoFocus
                            />
                        </div>
                        {errors.opening_cash ? (
                            <p className="text-[11px] text-destructive">
                                {errors.opening_cash}
                            </p>
                        ) : (
                            <p className="text-[11px] text-muted-foreground">
                                Count the cash currently in the drawer.
                            </p>
                        )}
                    </div>

                    <Button
                        type="submit"
                        className="h-11 w-full rounded-lg text-[13px] font-semibold shadow-sm"
                        disabled={processing}
                    >
                        {processing && (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        )}
                        Open register
                    </Button>

                    <div className="text-center">
                        <Link
                            href={route('dashboard')}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                        >
                            <ArrowLeft size={12} />
                            Go back to dashboard
                        </Link>
                    </div>
                </form>
            </div>
        </div>
    );
}
