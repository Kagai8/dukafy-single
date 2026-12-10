import NotificationBell from '@/components/NotificationBell';
import { CommandPalette } from '@/components/command-palette';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAppearance } from '@/hooks/use-appearance';
import { type BreadcrumbItem, type SharedData } from '@/types';
import { Link, usePage } from '@inertiajs/react';
import {
    Building2,
    ChevronDown,
    LogOut,
    Moon,
    Palette,
    Search,
    Sun,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

interface AppSidebarHeaderProps {
    breadcrumbs?: BreadcrumbItem[];
}

interface ShellProps {
    auth: {
        user?: {
            name?: string;
            email?: string;
        };
        roles?: string[] | null;
    };
    inventoryConfig?: {
        userContext?: {
            branch_name?: string | null;
            roles?: string[] | string | null;
        } | null;
    };
}

export function AppSidebarHeader({
    breadcrumbs: _breadcrumbs = [],
}: AppSidebarHeaderProps) {
    const { auth, inventoryConfig } = usePage<SharedData & ShellProps>().props;
    const { appearance, updateAppearance } = useAppearance();
    const [paletteOpen, setPaletteOpen] = useState(false);

    const userName = auth.user?.name ?? 'there';
    const firstName = userName.split(' ')[0];
    const initials = userName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
    const rawRoles = inventoryConfig?.userContext?.roles;
    const role =
        (Array.isArray(rawRoles) ? rawRoles[0] : rawRoles) ?? 'Team member';
    const roleLabel =
        role
            .split(/[-_ ]+/)[0]
            .charAt(0)
            .toUpperCase() +
        role
            .split(/[-_ ]+/)[0]
            .slice(1)
            .toLowerCase();
    const isDark = appearance === 'dark';

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === 'k'
            ) {
                event.preventDefault();
                setPaletteOpen((prev) => !prev);
            }
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <header className="sticky top-0 z-30 border-b border-border/70 bg-card/95 backdrop-blur-md">
            <div className="flex h-16 items-center gap-3 px-4 pl-16 lg:px-6 lg:pl-6">
                <button
                    type="button"
                    onClick={() => setPaletteOpen(true)}
                    aria-label="Open search"
                    className="relative flex h-10 w-full max-w-xl min-w-0 shrink items-center rounded-xl border border-transparent bg-muted/70 pr-14 pl-10 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted focus:border-ring focus:bg-card focus:ring-2 focus:ring-ring/25 focus:outline-none"
                >
                    <Search className="pointer-events-none absolute left-3.5 h-4 w-4" />
                    <span className="min-w-0 flex-1 truncate">
                        Search products, customers, invoices…
                    </span>
                    <kbd className="pointer-events-none absolute right-2.5 rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        ⌘ K
                    </kbd>
                </button>

                <CommandPalette
                    open={paletteOpen}
                    onOpenChange={setPaletteOpen}
                />

                <div className="relative ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                    <NotificationBell />

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <button className="flex items-center gap-2 rounded-full py-1 pr-1 pl-1 transition-opacity hover:opacity-85 focus:outline-none sm:pl-2">
                                <Avatar className="h-9 w-9 border border-border">
                                    <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">
                                        {initials || 'K'}
                                    </AvatarFallback>
                                </Avatar>
                                <span className="hidden flex-col items-start leading-tight sm:flex">
                                    <span className="text-[13px] font-semibold text-foreground">
                                        {firstName}
                                    </span>
                                    <span className="text-[10px] font-medium tracking-wide text-muted-foreground capitalize">
                                        {roleLabel}
                                    </span>
                                </span>
                                <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuLabel className="font-normal">
                                <p className="text-sm font-semibold text-foreground">
                                    {userName}
                                </p>
                                <p className="truncate text-xs text-muted-foreground">
                                    {auth.user?.email}
                                </p>
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild>
                                <Link href="/settings/appearance">
                                    <Palette className="h-4 w-4" />
                                    Appearance &amp; branding
                                </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                                <Link href="/company-settings">
                                    <Building2 className="h-4 w-4" />
                                    Company settings
                                </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() =>
                                    updateAppearance(isDark ? 'light' : 'dark')
                                }
                            >
                                {isDark ? (
                                    <Sun className="h-4 w-4" />
                                ) : (
                                    <Moon className="h-4 w-4" />
                                )}
                                {isDark ? 'Light mode' : 'Dark mode'}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild>
                                <Link
                                    href={route('logout')}
                                    method="post"
                                    as="button"
                                    className="w-full text-destructive focus:text-destructive"
                                >
                                    <LogOut className="h-4 w-4" />
                                    Sign out
                                </Link>
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
        </header>
    );
}
