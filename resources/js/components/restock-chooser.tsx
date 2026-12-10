import { router, usePage } from '@inertiajs/react';
import {
    ArrowLeftRight,
    ArrowRight,
    ClipboardCheck,
    PackageSearch,
    ShoppingCart,
} from 'lucide-react';

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { hasPermission } from '@/utilis/authorization';

export type RestockTarget = {
    product_id: number;
    branch_id?: number | null;
    name: string;
    sku?: string | null;
    branch_name?: string | null;
    current_stock: number;
    reorder_level?: number | null;
    reorder_quantity?: number | null;
};

type RestockChooserProps = {
    target: RestockTarget | null;
    onClose: () => void;
};

const formatQty = (value: number | null | undefined) =>
    Number(value ?? 0).toLocaleString('en-KE', {
        maximumFractionDigits: 3,
    });

export default function RestockChooser({
    target,
    onClose,
}: RestockChooserProps) {
    const { auth, warehousing } = usePage<{
        auth?: { permissions?: string[] };
        warehousing?: { pack_only?: boolean };
    }>().props;
    const permissions = auth?.permissions ?? [];
    const packOnly = !!warehousing?.pack_only;

    const options = [
        {
            key: 'purchase-order',
            title: 'Purchase order',
            description:
                'Buy from a supplier. Records cost, supplier and a purchase receipt.',
            icon: ShoppingCart,
            permission: 'access-purchase-orders',
            href: '/purchase-orders',
            prefill: true,
        },
        {
            key: 'transfer',
            title: packOnly ? 'Warehouse dispatch' : 'Stock transfer',
            description: packOnly
                ? 'Create a dispatch from the source branch on the warehouse board.'
                : 'Move stock you already own from another branch or warehouse.',
            icon: ArrowLeftRight,
            permission: 'access-stock-transfers',
            href: packOnly ? '/warehousing?tab=dispatch' : '/stock-transfers',
            prefill: !packOnly,
        },
        {
            key: 'adjustment',
            title: 'Stock correction',
            description:
                'Fix a count, found stock or damage. Needs a reason, no supplier or cost.',
            icon: ClipboardCheck,
            permission: 'access-manual-adjustments',
            href: '/stock-adjustment-requests',
            prefill: true,
        },
    ].filter(
        (option) =>
            !option.permission ||
            hasPermission(permissions, [option.permission]),
    );

    const openModule = (href: string, prefill: boolean) => {
        if (!target) return;

        onClose();

        if (!prefill) {
            router.visit(href);
            return;
        }

        const params = new URLSearchParams({
            restock: '1',
            product_id: String(target.product_id),
        });

        if (target.branch_id) {
            params.set('branch_id', String(target.branch_id));
        }

        const separator = href.includes('?') ? '&' : '?';
        router.visit(`${href}${separator}${params.toString()}`);
    };

    return (
        <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[440px]">
                <div className="border-b border-border/70 bg-muted/30 px-5 py-4">
                    <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            <PackageSearch className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                            <DialogTitle className="truncate text-[15px] font-semibold text-foreground">
                                Restock {target?.name}
                            </DialogTitle>
                            <DialogDescription className="truncate text-[11.5px] text-muted-foreground">
                                {target ? (
                                    <>
                                        {formatQty(target.current_stock)} left
                                        {target.reorder_level
                                            ? ` · reorder at ${formatQty(target.reorder_level)}`
                                            : ''}
                                        {target.branch_name
                                            ? ` · ${target.branch_name}`
                                            : ''}
                                    </>
                                ) : (
                                    'Choose how this stock arrives.'
                                )}
                            </DialogDescription>
                        </div>
                    </div>
                </div>

                <div className="space-y-2 px-4 py-4">
                    <p className="px-1 text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                        Where is it coming from?
                    </p>

                    {options.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                            You don't have access to a stock inflow module. Ask
                            an administrator to grant purchase order, transfer
                            or adjustment access.
                        </p>
                    ) : (
                        options.map((option) => {
                            const Icon = option.icon;

                            return (
                                <button
                                    key={option.key}
                                    type="button"
                                    onClick={() =>
                                        openModule(option.href, option.prefill)
                                    }
                                    className="group flex w-full items-start gap-3 rounded-xl border border-border/70 bg-card px-3 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                                >
                                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                                        <Icon className="h-4 w-4" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[13px] font-semibold text-foreground">
                                            {option.title}
                                        </span>
                                        <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted-foreground">
                                            {option.description}
                                        </span>
                                    </span>
                                    <ArrowRight className="mt-2 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                                </button>
                            );
                        })
                    )}

                    <p className="px-1 pt-1 text-[10.5px] leading-relaxed text-muted-foreground">
                        Corrections are for count fixes, not routine buying —
                        they leave no supplier or cost trail.
                    </p>
                </div>
            </DialogContent>
        </Dialog>
    );
}
