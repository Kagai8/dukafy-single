import { toast } from '@/components/custom-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Check, Pencil, Target, X } from 'lucide-react';
import { useEffect, useState } from 'react';

const GOAL_KEY = 'dukafy.dashboard.sales-goal';

function readGoal(): number {
    if (typeof window === 'undefined') {
        return 0;
    }

    const value = Number(window.localStorage.getItem(GOAL_KEY));

    return Number.isFinite(value) && value > 0 ? value : 0;
}

export function SalesGoal({ monthToDate }: { monthToDate: number }) {
    const [goal, setGoal] = useState(readGoal);
    const [editing, setEditing] = useState(() => readGoal() === 0);
    const [draft, setDraft] = useState(() => {
        const stored = readGoal();

        return stored > 0 ? String(stored) : '';
    });

    useEffect(() => {
        if (goal > 0) {
            window.localStorage.setItem(GOAL_KEY, String(goal));
        } else {
            window.localStorage.removeItem(GOAL_KEY);
        }
    }, [goal]);

    const percent = goal > 0 ? Math.round((monthToDate / goal) * 100) : 0;
    const progress = Math.min(1, Math.max(0, percent / 100));

    const now = new Date();
    const daysInMonth = new Date(
        now.getFullYear(),
        now.getMonth() + 1,
        0,
    ).getDate();
    const daysLeft = daysInMonth - now.getDate();

    const radius = 40;
    const circumference = 2 * Math.PI * radius;

    const save = () => {
        const parsed = Number(draft.replace(/[^0-9.]/g, ''));

        if (!Number.isFinite(parsed) || parsed <= 0) {
            toast.error('Enter a monthly target above zero.');
            return;
        }

        setGoal(Math.round(parsed));
        setEditing(false);
    };

    return (
        <section className="flex flex-col card-surface p-4">
            <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                        <Target className="h-4 w-4" />
                    </span>
                    <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                            Sales goal
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Month-to-date against target
                        </p>
                    </div>
                </div>
                {goal > 0 && !editing && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Edit sales goal"
                        onClick={() => {
                            setDraft(String(goal));
                            setEditing(true);
                        }}
                        className="text-muted-foreground hover:text-foreground"
                    >
                        <Pencil className="h-3.5 w-3.5" />
                    </Button>
                )}
            </div>

            {goal === 0 || editing ? (
                <div className="mt-4 flex flex-1 flex-col justify-center gap-3">
                    <p className="text-[12px] leading-snug text-muted-foreground">
                        {goal === 0
                            ? 'Set a monthly target to track how the month is pacing.'
                            : 'Update the target for this month.'}
                    </p>
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[11px] font-medium text-muted-foreground">
                                KSh
                            </span>
                            <Input
                                value={draft}
                                inputMode="numeric"
                                placeholder="300,000"
                                aria-label="Monthly sales target in KSh"
                                onChange={(event) =>
                                    setDraft(event.target.value)
                                }
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault();
                                        save();
                                    }
                                }}
                                className="h-9 pl-11 text-[13px] tabular"
                            />
                        </div>
                        <Button
                            type="button"
                            size="icon-sm"
                            aria-label="Save sales goal"
                            onClick={save}
                        >
                            <Check className="h-4 w-4" />
                        </Button>
                        {goal > 0 && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Cancel editing sales goal"
                                onClick={() => {
                                    setEditing(false);
                                    setDraft(String(goal));
                                }}
                            >
                                <X className="h-4 w-4" />
                            </Button>
                        )}
                    </div>
                </div>
            ) : (
                <div className="mt-4 flex flex-1 items-center gap-4">
                    <div className="relative h-[104px] w-[104px] shrink-0">
                        <svg
                            viewBox="0 0 104 104"
                            className="h-full w-full -rotate-90"
                            aria-hidden="true"
                        >
                            <circle
                                cx="52"
                                cy="52"
                                r={radius}
                                fill="none"
                                strokeWidth="9"
                                className="stroke-muted"
                            />
                            <circle
                                cx="52"
                                cy="52"
                                r={radius}
                                fill="none"
                                strokeWidth="9"
                                strokeLinecap="round"
                                strokeDasharray={`${progress * circumference} ${circumference}`}
                                className={cn(
                                    'transition-[stroke-dasharray] duration-500',
                                    percent >= 100
                                        ? 'stroke-success'
                                        : 'stroke-primary',
                                )}
                            />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className="text-[20px] leading-none font-semibold text-foreground tabular">
                                {percent}%
                            </span>
                            <span className="mt-1 text-[9.5px] font-medium tracking-wide text-muted-foreground uppercase">
                                achieved
                            </span>
                        </div>
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-[20px] leading-none font-semibold tracking-tight text-foreground tabular">
                            KSh {formatMoney(monthToDate)}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                            of KSh {formatMoney(goal)} target
                        </p>
                        <p className="mt-2 inline-flex rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-secondary-foreground">
                            {percent >= 100
                                ? 'Target reached — nice work'
                                : daysLeft === 0
                                  ? 'Last day of the month'
                                  : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}
                        </p>
                    </div>
                </div>
            )}
        </section>
    );
}
