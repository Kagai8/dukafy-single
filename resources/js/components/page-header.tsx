import { type BreadcrumbItem } from '@/types';
import { Link } from '@inertiajs/react';
import { ChevronRight } from 'lucide-react';
import { type ReactNode } from 'react';

interface PageHeaderProps {
    title: string;
    description: string;
    eyebrow?: string;
    count?: number;
    countLabel?: string;
    crumbs?: BreadcrumbItem[];
    actions?: ReactNode;
    children?: ReactNode;
}

export function PageHeader({
    title,
    description,
    eyebrow,
    count,
    countLabel = 'records',
    crumbs = [],
    actions,
    children,
}: PageHeaderProps) {
    return (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
                {crumbs.length > 0 && (
                    <nav
                        aria-label="Breadcrumb"
                        className="mb-2 flex flex-wrap items-center gap-1 text-[11px] font-medium text-muted-foreground"
                    >
                        {crumbs.map((crumb, index) => (
                            <span
                                key={`${crumb.title}-${index}`}
                                className="flex items-center gap-1"
                            >
                                {index > 0 && (
                                    <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
                                )}
                                {index < crumbs.length - 1 && crumb.href ? (
                                    <Link
                                        href={crumb.href}
                                        className="transition-colors hover:text-primary"
                                    >
                                        {crumb.title}
                                    </Link>
                                ) : (
                                    <span className="text-foreground/70">
                                        {crumb.title}
                                    </span>
                                )}
                            </span>
                        ))}
                    </nav>
                )}
                {eyebrow && (
                    <p className="mb-1.5 text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                        {eyebrow}
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-[22px] font-semibold tracking-tight text-foreground lg:text-[26px]">
                        {title}
                    </h1>
                    {typeof count === 'number' && (
                        <span className="rounded-full border border-border bg-card px-2.5 py-[3px] text-[11px] font-semibold text-muted-foreground tabular">
                            {count.toLocaleString()} {countLabel}
                        </span>
                    )}
                </div>
                <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
                    {description}
                </p>
                {children}
            </div>
            {actions && (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {actions}
                </div>
            )}
        </div>
    );
}
