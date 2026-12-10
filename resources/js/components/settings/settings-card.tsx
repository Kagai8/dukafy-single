import { cn } from '@/lib/utils';
import { type LucideIcon } from 'lucide-react';
import { type ReactNode } from 'react';

export function SettingsCard({
    icon: Icon,
    title,
    description,
    children,
    footer,
    tone = 'default',
}: {
    icon: LucideIcon;
    title: string;
    description?: string;
    children: ReactNode;
    footer?: ReactNode;
    tone?: 'default' | 'danger';
}) {
    return (
        <section
            className={cn(
                'overflow-hidden card-surface',
                tone === 'danger' && 'border-destructive/25',
            )}
        >
            <div className="flex items-start gap-3 border-b border-border/70 px-5 py-4">
                <span
                    className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                        tone === 'danger'
                            ? 'bg-destructive/10 text-destructive'
                            : 'bg-secondary text-primary',
                    )}
                >
                    <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                    <h2 className="text-[14.5px] font-semibold text-foreground">
                        {title}
                    </h2>
                    {description && (
                        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>
            </div>
            <div className="px-5 py-5">{children}</div>
            {footer && (
                <div className="border-t border-border/70 bg-muted/30 px-5 py-3">
                    {footer}
                </div>
            )}
        </section>
    );
}
