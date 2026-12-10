import { type SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import {
    ArrowLeftRight,
    ArrowRight,
    BarChart3,
    Boxes as BoxesIcon,
    Store as BranchIcon,
    Building2,
    Car,
    ChevronDown,
    ClipboardList,
    CreditCard,
    FileText,
    FolderTree,
    HandCoins,
    Headset,
    History,
    KeyRound,
    LayoutGrid,
    ListChecks,
    LogOut,
    Menu,
    Monitor,
    Package,
    Palette,
    ReceiptText,
    RotateCcw,
    Send,
    Settings,
    ShieldCheck,
    ShoppingBag,
    ShoppingBasket,
    ShoppingCart,
    SlidersHorizontal,
    Tag,
    Truck,
    Users2,
    Users as UsersIcon,
    UtensilsCrossed,
    Wallet,
    Wand2,
    Warehouse,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

export interface NavChild {
    title: string;
    href: string;
    icon: typeof Package;
    permission?: string | string[];
    /** Business catalogue this entry belongs to. */
    capability?: 'products' | 'services' | 'recipes';
    /** Hidden once every branch in scope runs a warehouse pack. */
    hiddenWhenPackOnly?: boolean;
    /** Permission that keeps the child visible despite `hiddenWhenPackOnly`. */
    packOnlyException?: string;
}

export interface NavItem {
    title: string;
    href?: string;
    icon: typeof LayoutGrid;
    permission?: string | string[];
    requiresWarehouse?: boolean;
    /** Business catalogue this entry belongs to. */
    capability?: 'products' | 'services' | 'recipes';
    /** Hidden once every branch in scope runs a warehouse pack. */
    hiddenWhenPackOnly?: boolean;
    children?: NavChild[];
}

export const navItems: NavItem[] = [
    { title: 'Dashboard', href: '/dashboard', icon: LayoutGrid },
    {
        title: 'POS',
        href: '/pos',
        icon: Monitor,
        permission: 'access-pos',
    },
    {
        title: 'Inventory',
        icon: BoxesIcon,
        children: [
            {
                title: 'Products',
                href: '/products',
                icon: Package,
                permission: 'access-products',
                capability: 'products',
            },
            {
                title: 'Services',
                href: '/services',
                icon: Wand2,
                permission: 'access-products',
                capability: 'services',
            },
            {
                title: 'Cafe / Restaurant',
                href: '/cafe',
                icon: UtensilsCrossed,
                permission: 'access-products',
                capability: 'recipes',
            },
            {
                title: 'Brands',
                href: '/brands',
                icon: Tag,
                permission: 'access-brands',
            },
            {
                title: 'Categories',
                href: '/categories',
                icon: FolderTree,
                permission: 'access-categories',
            },
            {
                title: 'General Stock',
                href: '/stocks',
                icon: Warehouse,
                permission: 'access-general-stock',
                capability: 'products',
            },
            {
                title: 'Manual Adjustments',
                href: '/stock-adjustment-requests',
                icon: SlidersHorizontal,
                permission: 'access-manual-adjustments',
                capability: 'products',
            },
            {
                title: 'Adjustment Reasons',
                href: '/adjustmentreasons',
                icon: ClipboardList,
                permission: 'access-adjustment-reasons',
                capability: 'products',
            },
            {
                title: 'Stock History',
                href: '/stock-adjustments',
                icon: History,
                permission: 'access-stock-adjustments',
                capability: 'products',
            },
            {
                title: 'Stock Transfers',
                href: '/stock-transfers',
                icon: ArrowLeftRight,
                permission: 'access-stock-transfers',
                capability: 'products',
                hiddenWhenPackOnly: true,
            },
            {
                title: 'Transfer Items',
                href: '/stock-transfer-items',
                icon: ListChecks,
                permission: 'access-stock-transfer-reports',
                capability: 'products',
                hiddenWhenPackOnly: true,
            },
        ],
    },
    {
        title: 'Warehousing',
        href: '/warehousing',
        icon: Warehouse,
        requiresWarehouse: true,
        capability: 'products',
        permission: [
            'access-general-stock',
            'access-stock-transfers',
            'access-purchase-orders',
            'access-supplier-returns',
            'access-warehousing',
            'access-cycle-counts',
            'access-docks',
            'access-tasks',
            'book-dock-slots',
            'manage-docks',
            'manage-tasks',
            'perform-tasks',
        ],
    },
    {
        title: 'Purchases',
        icon: FileText,
        capability: 'products',
        children: [
            {
                title: 'Purchase Orders',
                href: '/purchase-orders',
                icon: ClipboardList,
                permission: 'access-purchase-orders',
                hiddenWhenPackOnly: true,
                // Approvers still need the register to clear shop sign-offs.
                packOnlyException: 'approve-purchase-orders',
            },
            {
                title: 'Order Items',
                href: '/purchase-order-items',
                icon: ListChecks,
                permission: 'access-purchase-order-items',
                hiddenWhenPackOnly: true,
            },
        ],
    },
    {
        // Returns sit next to the supplier directory: goods going back out are
        // a different concern from the purchase register they may point to.
        title: 'Suppliers',
        icon: Truck,
        children: [
            {
                title: 'Suppliers',
                href: '/suppliers',
                icon: Truck,
                permission: 'access-suppliers',
            },
            {
                title: 'Supplier Returns',
                href: '/supplier-returns',
                icon: RotateCcw,
                permission: 'access-supplier-returns',
                capability: 'products',
                hiddenWhenPackOnly: true,
            },
        ],
    },
    {
        title: 'Sales',
        icon: ShoppingCart,
        children: [
            {
                title: 'Invoices',
                href: '/invoices',
                icon: ReceiptText,
                permission: 'access-invoices',
            },
            {
                title: 'Returns',
                href: '/returns',
                icon: RotateCcw,
                permission: 'access-returns',
            },
            {
                title: 'Warranty',
                href: '/warranty',
                icon: ShieldCheck,
                permission: 'access-sales',
            },
            {
                title: 'Quotations',
                href: '/quotations',
                icon: FileText,
                permission: 'access-quotations',
            },
            {
                title: 'Sales',
                href: '/sales',
                icon: ShoppingBag,
                permission: 'access-sales',
            },
            {
                title: 'Sale Items',
                href: '/sale-items',
                icon: ShoppingBasket,
                permission: 'access-sale-items',
            },
            {
                title: 'Payments',
                href: '/payments',
                icon: CreditCard,
                permission: 'access-payments',
            },
            {
                title: 'Debts & Credits',
                href: '/debts',
                icon: HandCoins,
                permission: 'access-debts',
            },
            {
                title: 'Outgoing Payments',
                href: '/payments-to-customers',
                icon: Send,
                permission: 'access-outgoing-payments',
            },
            {
                title: 'POS Sessions',
                href: '/pos-sessions',
                icon: Monitor,
                permission: 'access-pos-reports',
            },
        ],
    },
    {
        title: 'Customers',
        href: '/customers',
        icon: Users2,
        permission: 'access-customers',
    },
    {
        title: 'Fleet',
        href: '/fleet',
        icon: Car,
        permission: 'access-fleet',
    },
    {
        title: 'Expenses',
        href: '/expenses',
        icon: ReceiptText,
        permission: 'access-expenses',
    },
    {
        title: 'Reports',
        href: '/reports',
        icon: BarChart3,
        permission: 'access-reports',
    },
    {
        title: 'Settings',
        icon: Settings,
        children: [
            {
                title: 'Appearance & branding',
                href: '/settings/appearance',
                icon: Palette,
            },
            {
                title: 'Branches',
                href: '/branches',
                icon: BranchIcon,
                permission: 'access-branches',
            },
            {
                title: 'Users',
                href: '/users',
                icon: UsersIcon,
                permission: 'access-users',
            },
            {
                title: 'Roles',
                href: '/roles',
                icon: ShieldCheck,
                permission: 'access-roles',
            },
            {
                title: 'Permissions',
                href: '/permissions',
                icon: KeyRound,
                permission: 'access-permissions',
            },
            {
                title: 'Company Settings',
                href: '/company-settings',
                icon: Building2,
                permission: 'access-company-settings',
            },
            {
                title: 'Payment Settings',
                href: '/settings/payments',
                icon: Wallet,
                permission: 'access-payment-settings',
            },
        ],
    },
];

interface ShellProps {
    auth: {
        permissions?: string[];
        roles?: string[] | null;
    };
    inventoryConfig?: {
        userContext?: {
            branch_name?: string | null;
            branch_address?: string | null;
        } | null;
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
    supportEmail?: string;
}

export function AppSidebar() {
    const page = usePage<SharedData & ShellProps>();
    const { auth, inventoryConfig, supportEmail } = page.props;
    const warehouseEntitled = page.props.warehousing?.entitled ?? false;
    const packOnly = page.props.warehousing?.pack_only ?? false;
    const catalogue: Record<'products' | 'services' | 'recipes', boolean> = {
        products: page.props.catalogue?.products ?? true,
        services: page.props.catalogue?.services ?? false,
        recipes: page.props.catalogue?.recipes ?? false,
    };
    const capabilityOn = (capability?: 'products' | 'services' | 'recipes') =>
        !capability || catalogue[capability];
    const url = page.url;
    const permissions = auth.permissions ?? [];
    const isSuperAdmin = auth.roles?.includes('super-administrator') ?? false;
    const branchName = inventoryConfig?.userContext?.branch_name;
    const branchAddress = inventoryConfig?.userContext?.branch_address;

    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const closeMobile = () => setIsMobileOpen(false);

    const canSee = (permission?: string | string[]) =>
        isSuperAdmin ||
        !permission ||
        (Array.isArray(permission)
            ? permission.some((item) => permissions.includes(item))
            : permissions.includes(permission));

    const isActive = (href: string) => {
        const path = url.split('?')[0];
        return href === '/dashboard'
            ? path === '/dashboard'
            : path === href || path.startsWith(`${href}/`);
    };

    const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(
        () => {
            const initial: Record<string, boolean> = {};

            navItems.forEach((item) => {
                if (item.children?.some((child) => isActive(child.href))) {
                    initial[item.title] = true;
                }
            });

            return initial;
        },
    );

    const toggleGroup = (title: string) =>
        setOpenGroups((prev) => ({ ...prev, [title]: !prev[title] }));

    useEffect(() => {
        const path = url.split('?')[0];

        navItems.forEach((item) => {
            const hasActiveChild = item.children?.some(
                (child) =>
                    path === child.href || path.startsWith(`${child.href}/`),
            );

            if (hasActiveChild) {
                setOpenGroups((prev) =>
                    prev[item.title] ? prev : { ...prev, [item.title]: true },
                );
            }
        });

        setIsMobileOpen(false);
    }, [url]);

    useEffect(() => {
        if (!isMobileOpen) {
            return;
        }

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setIsMobileOpen(false);
            }
        };

        document.addEventListener('keydown', onKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [isMobileOpen]);

    const childVisible = (child: NavChild) =>
        capabilityOn(child.capability) &&
        canSee(child.permission) &&
        !(
            packOnly &&
            child.hiddenWhenPackOnly &&
            !(child.packOnlyException && canSee(child.packOnlyException))
        );

    const visibleItems = navItems.filter((item) => {
        if (!capabilityOn(item.capability)) {
            return false;
        }

        if (item.requiresWarehouse && !warehouseEntitled) {
            return false;
        }

        if (packOnly && item.hiddenWhenPackOnly) {
            return false;
        }

        if (item.children) {
            return item.children.some(childVisible);
        }

        return canSee(item.permission);
    });

    return (
        <>
            <button
                onClick={() => setIsMobileOpen(true)}
                className={`fixed top-4 left-4 z-50 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm lg:hidden ${isMobileOpen ? 'hidden' : ''}`}
                aria-label="Open navigation"
            >
                <Menu className="h-5 w-5" />
            </button>

            {isMobileOpen && (
                <div
                    className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden"
                    onClick={closeMobile}
                />
            )}

            <aside
                className={`sidebar-shell fixed top-0 left-0 z-40 flex h-screen w-[252px] flex-col border-r border-sidebar-border bg-sidebar transition-[width,transform] duration-300 lg:sticky lg:translate-x-0 ${
                    isMobileOpen ? 'translate-x-0' : '-translate-x-full'
                }`}
            >
                <div className="flex items-center justify-between px-5 pt-6 pb-5">
                    <Link
                        href="/dashboard"
                        onClick={closeMobile}
                        className="sidebar-brand-link flex items-center gap-3"
                    >
                        <img
                            src="/brand/dukafy-mark.svg"
                            alt=""
                            className="h-10 w-10 rounded-xl shadow-[0_6px_16px_-6px_rgba(4,120,87,0.6)]"
                        />
                        <span className="sidebar-label flex flex-col leading-tight">
                            <span className="text-[21px] font-semibold tracking-tight text-sidebar-foreground">
                                Duka-Fy
                            </span>
                            <span className="text-[10px] font-medium tracking-[0.02em] text-muted-foreground">
                                Retail runs smarter
                            </span>
                        </span>
                    </Link>
                    <button
                        onClick={closeMobile}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden"
                        aria-label="Close navigation"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {canSee('access-branches') && (
                    <Link
                        href="/branches"
                        onClick={closeMobile}
                        title="Switch branch"
                        className="sidebar-branch group mx-4 mb-5 flex items-center gap-2.5 rounded-2xl border border-sidebar-border bg-card px-3 py-2.5 shadow-[0_1px_2px_rgba(16,35,26,0.04)] transition-colors hover:border-primary/40"
                    >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                            <BranchIcon className="h-4 w-4" />
                        </span>
                        <span className="sidebar-label flex min-w-0 flex-1 flex-col leading-tight">
                            <span className="truncate text-[12.5px] font-semibold text-foreground">
                                {branchName ?? 'All branches'}
                            </span>
                            <span className="truncate text-[10.5px] text-muted-foreground">
                                {branchAddress ||
                                    (branchName
                                        ? 'Active branch'
                                        : 'Choose a branch')}
                            </span>
                        </span>
                        <ChevronDown className="sidebar-rail-hide h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:text-primary" />
                    </Link>
                )}

                <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
                    {visibleItems.map((item) => {
                        if (item.children) {
                            const children = item.children.filter(childVisible);
                            const groupActive = children.some((child) =>
                                isActive(child.href),
                            );
                            const isOpen = openGroups[item.title] ?? false;

                            return (
                                <div
                                    key={item.title}
                                    className="sidebar-group pt-1"
                                >
                                    <button
                                        onClick={() => toggleGroup(item.title)}
                                        title={item.title}
                                        className={`sidebar-item flex h-10 w-full items-center gap-3 rounded-xl px-3 text-[13px] font-semibold transition-colors ${
                                            groupActive
                                                ? 'text-primary'
                                                : 'text-sidebar-foreground/75 hover:bg-secondary hover:text-secondary-foreground'
                                        }`}
                                    >
                                        <span
                                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                                                groupActive
                                                    ? 'bg-secondary text-primary'
                                                    : 'bg-transparent text-sidebar-foreground/70'
                                            }`}
                                        >
                                            <item.icon className="h-4 w-4" />
                                        </span>
                                        <span className="sidebar-label flex-1 truncate text-left">
                                            {item.title}
                                        </span>
                                        <ChevronDown
                                            className={`sidebar-rail-hide h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}
                                        />
                                    </button>

                                    <div
                                        className={`sidebar-rail-panel mt-1 ml-[22px] space-y-0.5 border-l border-dashed border-border pb-1 pl-3 ${isOpen ? '' : 'hidden'}`}
                                    >
                                        {children.map((child) => {
                                            const active = isActive(child.href);

                                            return (
                                                <Link
                                                    key={child.href}
                                                    href={child.href}
                                                    onClick={closeMobile}
                                                    className={`flex h-9 items-center gap-2 rounded-lg px-2.5 text-[12.5px] transition-colors ${
                                                        active
                                                            ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                                                            : 'text-muted-foreground hover:bg-secondary hover:text-secondary-foreground'
                                                    }`}
                                                    aria-current={
                                                        active
                                                            ? 'page'
                                                            : undefined
                                                    }
                                                >
                                                    <child.icon
                                                        className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-primary-foreground' : 'text-muted-foreground/70'}`}
                                                    />
                                                    <span className="truncate">
                                                        {child.title}
                                                    </span>
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        }

                        return (
                            <Link
                                key={item.title}
                                href={item.href ?? '/dashboard'}
                                onClick={closeMobile}
                                title={item.title}
                                className={`sidebar-item mt-1 flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-semibold transition-colors ${
                                    isActive(item.href ?? '')
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'text-sidebar-foreground/75 hover:bg-secondary hover:text-secondary-foreground'
                                }`}
                                aria-current={
                                    isActive(item.href ?? '')
                                        ? 'page'
                                        : undefined
                                }
                            >
                                <item.icon className="h-4 w-4 shrink-0" />
                                <span className="sidebar-label truncate">
                                    {item.title}
                                </span>
                            </Link>
                        );
                    })}
                </nav>

                <div className="px-3 pb-4">
                    <div className="sidebar-help rounded-2xl border border-border/70 bg-secondary/60 p-4">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-card text-primary">
                            <Headset className="h-4 w-4" />
                        </span>
                        <p className="mt-2.5 text-[13px] font-semibold text-foreground">
                            Need a hand?
                        </p>
                        <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                            Guides, videos and support to help you get more from
                            Duka-Fy.
                        </p>
                        <a
                            href={`mailto:${supportEmail ?? 'support@dukafy.co.ke'}`}
                            className="group mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
                        >
                            Visit help center
                            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </a>
                    </div>
                    <Link
                        href={route('logout')}
                        method="post"
                        as="button"
                        title="Sign out"
                        className="sidebar-signout mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                        <LogOut className="h-4 w-4" />
                        <span className="sidebar-label">Sign out</span>
                    </Link>
                </div>
            </aside>
        </>
    );
}
