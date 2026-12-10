import { navItems, type NavChild } from '@/components/app-sidebar';
import {
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandSeparator,
} from '@/components/ui/command';
import { StatusPill } from '@/components/ui/status-pill';
import { useAppearance } from '@/hooks/use-appearance';
import { cn } from '@/lib/utils';
import { type SharedData } from '@/types';
import { router, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    Building2,
    CornerDownLeft,
    FileText,
    Moon,
    Package,
    Plus,
    Receipt,
    ShoppingCart,
    Sun,
    UtensilsCrossed,
    Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

interface SearchHit {
    id: number;
    title: string;
    subtitle: string;
    url: string;
    type?: 'product' | 'service' | 'dish';
    stock?: number | null;
    amount?: number;
    status?: string;
}

interface SearchResults {
    products: SearchHit[];
    customers: SearchHit[];
    invoices: SearchHit[];
}

const emptyResults: SearchResults = {
    products: [],
    customers: [],
    invoices: [],
};

const money = (value?: number) =>
    new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0 }).format(
        Number(value ?? 0),
    );

const initials = (name: string) =>
    name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');

function Kbd({ children }: { children: ReactNode }) {
    return (
        <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-muted/60 px-1 font-sans text-[10px] font-semibold text-muted-foreground">
            {children}
        </kbd>
    );
}

function IconTile({
    children,
    tone = 'muted',
}: {
    children: ReactNode;
    tone?: 'muted' | 'primary';
}) {
    return (
        <span
            className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                tone === 'primary'
                    ? 'bg-primary/10 text-primary'
                    : 'bg-muted text-muted-foreground',
            )}
        >
            {children}
        </span>
    );
}

interface CommandPaletteProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

interface ShellProps {
    auth: {
        permissions?: string[];
        roles?: string[] | null;
    };
    warehousing?: {
        entitled?: boolean;
        pack_only?: boolean;
    };
    catalogue?: {
        products?: boolean;
        services?: boolean;
        recipes?: boolean;
    };
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
    const { auth, warehousing, catalogue } = usePage<SharedData & ShellProps>()
        .props;
    const warehouseEntitled = warehousing?.entitled ?? false;
    const packOnly = warehousing?.pack_only ?? false;
    const productCatalogue = catalogue?.products ?? true;
    const { appearance, updateAppearance } = useAppearance();
    const [term, setTerm] = useState('');
    const [results, setResults] = useState<SearchResults>(emptyResults);
    const [loading, setLoading] = useState(false);

    const permissions = auth.permissions ?? [];
    const isSuperAdmin = auth.roles?.includes('super-administrator') ?? false;
    const canSee = (permission?: string | string[]) =>
        isSuperAdmin ||
        !permission ||
        (Array.isArray(permission)
            ? permission.some((item) => permissions.includes(item))
            : permissions.includes(permission));

    const destinations = useMemo(() => {
        const catalogueDefaults = {
            products: catalogue?.products ?? true,
            services: catalogue?.services ?? false,
            recipes: catalogue?.recipes ?? false,
        };

        const catalogueOn = (
            capability?: 'products' | 'services' | 'recipes',
        ) => !capability || catalogueDefaults[capability];

        const list: Array<{
            title: string;
            group: string;
            href: string;
            icon: typeof Package;
        }> = [];

        const childVisible = (child: NavChild) =>
            canSee(child.permission) &&
            catalogueOn(child.capability) &&
            !(
                packOnly &&
                child.hiddenWhenPackOnly &&
                !(child.packOnlyException && canSee(child.packOnlyException))
            );

        navItems
            .filter((item) => !item.requiresWarehouse || warehouseEntitled)
            .filter((item) => catalogueOn(item.capability))
            .filter((item) =>
                item.children
                    ? item.children.some(childVisible)
                    : canSee(item.permission),
            )
            .forEach((item) => {
                if (item.children) {
                    item.children.filter(childVisible).forEach((child) =>
                        list.push({
                            title: child.title,
                            group: item.title,
                            href: child.href,
                            icon: child.icon,
                        }),
                    );
                } else if (item.href) {
                    list.push({
                        title: item.title,
                        group: 'Overview',
                        href: item.href,
                        icon: item.icon,
                    });
                }
            });

        return list;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [permissions, isSuperAdmin, packOnly, warehouseEntitled, catalogue]);

    useEffect(() => {
        if (!open) {
            setTerm('');
            setResults(emptyResults);
            setLoading(false);
        }
    }, [open]);

    useEffect(() => {
        const query = term.trim();

        if (!open || query.length < 2) {
            setResults(emptyResults);
            setLoading(false);
            return;
        }

        const controller = new AbortController();
        setLoading(true);
        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(
                    `/search?q=${encodeURIComponent(query)}`,
                    {
                        headers: { Accept: 'application/json' },
                        signal: controller.signal,
                    },
                );

                if (!response.ok) {
                    throw new Error('Search failed');
                }

                const payload = (await response.json()) as SearchResults;
                setResults({
                    products: payload.products ?? [],
                    customers: payload.customers ?? [],
                    invoices: payload.invoices ?? [],
                });
            } catch (error) {
                if ((error as Error).name !== 'AbortError') {
                    setResults(emptyResults);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [term, open]);

    const go = (url: string) => {
        onOpenChange(false);
        router.visit(url);
    };

    useEffect(() => {
        if (!open) return;

        const onKey = (event: KeyboardEvent) => {
            if (!(event.metaKey || event.ctrlKey)) return;
            const key = event.key.toLowerCase();

            if (key === 'i' && canSee('access-invoices')) {
                event.preventDefault();
                go('/invoices?create=1');
            } else if (key === 'p' && canSee('access-payments')) {
                event.preventDefault();
                go('/payments');
            } else if (
                key === 'n' &&
                canSee('access-products') &&
                productCatalogue
            ) {
                event.preventDefault();
                go('/products?create=1');
            }
        };

        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, permissions, isSuperAdmin, productCatalogue]);

    const hasResults =
        results.products.length +
            results.customers.length +
            results.invoices.length >
        0;

    return (
        <CommandDialog
            open={open}
            onOpenChange={onOpenChange}
            title="Command palette"
            description="Search records or jump to a module"
            className="sm:max-w-[640px]"
            showCloseButton={false}
        >
            <span className="pointer-events-none absolute top-[19px] right-4 z-10 hidden rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground sm:block">
                ESC
            </span>
            <CommandInput
                value={term}
                onValueChange={setTerm}
                placeholder="Search customers, products, invoices, or type a command…"
                className="pr-14"
            />
            <CommandList>
                <CommandEmpty>
                    {loading ? 'Searching…' : 'No matches found.'}
                </CommandEmpty>

                <CommandGroup heading="Quick actions">
                    {canSee('access-invoices') && (
                        <CommandItem
                            value="create invoice new billing"
                            onSelect={() => go('/invoices?create=1')}
                        >
                            <IconTile tone="primary">
                                <Plus />
                            </IconTile>
                            <div className="flex min-w-0 flex-1 flex-col">
                                <span className="text-[13.5px] font-medium text-foreground">
                                    Create invoice
                                </span>
                                <span className="truncate text-[12px] text-muted-foreground">
                                    Start a new sales invoice
                                </span>
                            </div>
                            <span className="flex items-center gap-1">
                                <Kbd>⌘</Kbd>
                                <Kbd>I</Kbd>
                                <CornerDownLeft className="ml-1 h-3.5 w-3.5 text-muted-foreground/60" />
                            </span>
                        </CommandItem>
                    )}
                    {canSee('access-payments') && (
                        <CommandItem
                            value="record payment collect money"
                            onSelect={() => go('/payments')}
                        >
                            <IconTile>
                                <Receipt />
                            </IconTile>
                            <div className="flex min-w-0 flex-1 flex-col">
                                <span className="text-[13.5px] font-medium text-foreground">
                                    Record payment
                                </span>
                                <span className="truncate text-[12px] text-muted-foreground">
                                    Record a customer payment
                                </span>
                            </div>
                            <span className="flex items-center gap-1">
                                <Kbd>⌘</Kbd>
                                <Kbd>P</Kbd>
                                <CornerDownLeft className="ml-1 h-3.5 w-3.5 text-muted-foreground/60" />
                            </span>
                        </CommandItem>
                    )}
                    {canSee('access-products') && productCatalogue && (
                        <CommandItem
                            value="new product add inventory item"
                            onSelect={() => go('/products?create=1')}
                        >
                            <IconTile>
                                <Package />
                            </IconTile>
                            <div className="flex min-w-0 flex-1 flex-col">
                                <span className="text-[13.5px] font-medium text-foreground">
                                    New product
                                </span>
                                <span className="truncate text-[12px] text-muted-foreground">
                                    Add a new product to inventory
                                </span>
                            </div>
                            <span className="flex items-center gap-1">
                                <Kbd>⌘</Kbd>
                                <Kbd>N</Kbd>
                                <CornerDownLeft className="ml-1 h-3.5 w-3.5 text-muted-foreground/60" />
                            </span>
                        </CommandItem>
                    )}
                </CommandGroup>

                {results.customers.length > 0 && (
                    <>
                        <CommandSeparator />
                        <CommandGroup heading="Customers">
                            {results.customers.map((hit) => (
                                <CommandItem
                                    key={`customer-${hit.id}`}
                                    value={`customer ${hit.title} ${hit.subtitle}`}
                                    onSelect={() => go(hit.url)}
                                >
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                                        {initials(hit.title)}
                                    </span>
                                    <div className="flex min-w-0 flex-1 flex-col">
                                        <span className="truncate text-[13.5px] font-medium text-foreground">
                                            {hit.title}
                                        </span>
                                        <span className="truncate text-[12px] text-muted-foreground">
                                            {hit.subtitle}
                                        </span>
                                    </div>
                                    <span className="hidden text-[11.5px] text-muted-foreground sm:block">
                                        Customer
                                    </span>
                                    <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground/60" />
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </>
                )}

                {results.products.length > 0 && (
                    <>
                        <CommandSeparator />
                        <CommandGroup heading="Catalogue">
                            {results.products.map((hit) => (
                                <CommandItem
                                    key={`product-${hit.id}`}
                                    value={`product ${hit.title} ${hit.subtitle}`}
                                    onSelect={() => go(hit.url)}
                                >
                                    <IconTile>
                                        {hit.type === 'service' ? (
                                            <Wrench />
                                        ) : hit.type === 'dish' ? (
                                            <UtensilsCrossed />
                                        ) : (
                                            <Package />
                                        )}
                                    </IconTile>
                                    <div className="flex min-w-0 flex-1 flex-col">
                                        <span className="truncate text-[13.5px] font-medium text-foreground">
                                            {hit.title}
                                        </span>
                                        <span className="truncate text-[12px] text-muted-foreground">
                                            {hit.subtitle}
                                        </span>
                                    </div>
                                    {hit.type && hit.type !== 'product' ? (
                                        <span className="hidden text-[11.5px] text-muted-foreground sm:block">
                                            {hit.type === 'service'
                                                ? 'Service'
                                                : 'Dish'}
                                        </span>
                                    ) : (hit.stock ?? 0) > 0 ? (
                                        <StatusPill
                                            tone="success"
                                            status={`In stock (${hit.stock})`}
                                        />
                                    ) : (
                                        <StatusPill
                                            tone="danger"
                                            status="Out of stock"
                                        />
                                    )}
                                    <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground/60" />
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </>
                )}

                {results.invoices.length > 0 && (
                    <>
                        <CommandSeparator />
                        <CommandGroup heading="Invoices">
                            {results.invoices.map((hit) => (
                                <CommandItem
                                    key={`invoice-${hit.id}`}
                                    value={`invoice ${hit.title} ${hit.subtitle}`}
                                    onSelect={() => go(hit.url)}
                                >
                                    <IconTile>
                                        <FileText />
                                    </IconTile>
                                    <div className="flex min-w-0 flex-1 flex-col">
                                        <span className="truncate text-[13.5px] font-medium text-foreground">
                                            {hit.title}
                                        </span>
                                        <span className="truncate text-[12px] text-muted-foreground">
                                            {hit.subtitle}
                                        </span>
                                    </div>
                                    <span className="text-[12.5px] font-semibold whitespace-nowrap text-foreground tabular">
                                        KSh {money(hit.amount)}
                                    </span>
                                    {hit.status && (
                                        <StatusPill status={hit.status} />
                                    )}
                                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/60" />
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </>
                )}

                {term.trim().length > 0 && (
                    <>
                        {hasResults && <CommandSeparator />}

                        <CommandGroup heading="Jump to">
                            {destinations.map((item) => (
                                <CommandItem
                                    key={item.href}
                                    value={`go ${item.title} ${item.group} ${item.href}`}
                                    onSelect={() => go(item.href)}
                                >
                                    <IconTile>
                                        <item.icon />
                                    </IconTile>
                                    <span className="text-[13.5px] font-medium text-foreground">
                                        {item.title}
                                    </span>
                                    <span className="ml-auto text-[11.5px] text-muted-foreground">
                                        {item.group}
                                    </span>
                                </CommandItem>
                            ))}
                        </CommandGroup>

                        <CommandSeparator />

                        <CommandGroup heading="Actions">
                            {canSee('access-pos') && (
                                <CommandItem
                                    value="new sale pos checkout"
                                    onSelect={() => go('/pos')}
                                >
                                    <IconTile>
                                        <ShoppingCart />
                                    </IconTile>
                                    <span className="text-[13.5px] font-medium text-foreground">
                                        New sale
                                    </span>
                                    <span className="ml-auto text-[11.5px] text-muted-foreground">
                                        POS
                                    </span>
                                </CommandItem>
                            )}
                            {canSee('access-branches') && (
                                <CommandItem
                                    value="switch branch location"
                                    onSelect={() => go('/branches')}
                                >
                                    <IconTile>
                                        <Building2 />
                                    </IconTile>
                                    <span className="text-[13.5px] font-medium text-foreground">
                                        Switch branch
                                    </span>
                                </CommandItem>
                            )}
                            <CommandItem
                                value="toggle theme dark light appearance"
                                onSelect={() => {
                                    updateAppearance(
                                        appearance === 'dark'
                                            ? 'light'
                                            : 'dark',
                                    );
                                    onOpenChange(false);
                                }}
                            >
                                <IconTile>
                                    {appearance === 'dark' ? <Sun /> : <Moon />}
                                </IconTile>
                                <span className="text-[13.5px] font-medium text-foreground">
                                    Switch to{' '}
                                    {appearance === 'dark' ? 'light' : 'dark'}{' '}
                                    mode
                                </span>
                            </CommandItem>
                        </CommandGroup>
                    </>
                )}
            </CommandList>

            <div className="flex items-center justify-between gap-3 border-t border-border/70 bg-muted/30 px-4 py-2.5 text-[11px] text-muted-foreground">
                <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1">
                        <Kbd>↑</Kbd>
                        <Kbd>↓</Kbd>
                        <span className="ml-0.5">to navigate</span>
                    </span>
                    <span className="flex items-center gap-1">
                        <Kbd>↵</Kbd>
                        <span className="ml-0.5">to select</span>
                    </span>
                    <span className="hidden items-center gap-1 sm:flex">
                        <Kbd>esc</Kbd>
                        <span className="ml-0.5">to close</span>
                    </span>
                </div>
                <span className="hidden sm:block">Powered by Duka-Fy</span>
            </div>
        </CommandDialog>
    );
}

export default CommandPalette;
