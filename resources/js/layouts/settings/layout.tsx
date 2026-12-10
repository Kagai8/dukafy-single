import { PageHeader } from '@/components/page-header';
import { cn } from '@/lib/utils';
import { edit as editAppearance } from '@/routes/appearance';
import { edit as editPassword } from '@/routes/password';
import { edit } from '@/routes/profile';
import { show } from '@/routes/two-factor';
import { Link } from '@inertiajs/react';
import {
    KeyRound,
    Palette,
    ShieldCheck,
    UserRound,
    type LucideIcon,
} from 'lucide-react';
import { type PropsWithChildren } from 'react';

const navItems: Array<{
    title: string;
    href: string;
    icon: LucideIcon;
}> = [
    { title: 'Profile', href: edit().url, icon: UserRound },
    { title: 'Password', href: editPassword().url, icon: KeyRound },
    { title: 'Two-factor', href: show.url(), icon: ShieldCheck },
    { title: 'Appearance', href: editAppearance().url, icon: Palette },
];

export default function SettingsLayout({
    children,
    wide = false,
}: PropsWithChildren<{ wide?: boolean }>) {
    if (typeof window === 'undefined') {
        return null;
    }

    const currentPath = window.location.pathname;

    return (
        <div className="flex h-full flex-1 flex-col gap-5 p-4 lg:p-6">
            <PageHeader
                title="Settings"
                description="Your profile, security and display preferences."
            />

            <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
                <nav className="-mx-1 flex overflow-x-auto card-surface p-1.5 [scrollbar-width:none] lg:mx-0 lg:w-[210px] lg:shrink-0 lg:flex-col [&::-webkit-scrollbar]:hidden">
                    {navItems.map((item) => {
                        const active = currentPath === item.href;

                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                aria-current={active ? 'page' : undefined}
                                className={cn(
                                    'flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors',
                                    active
                                        ? 'bg-secondary text-primary'
                                        : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                                )}
                            >
                                <item.icon className="h-4 w-4" />
                                {item.title}
                            </Link>
                        );
                    })}
                </nav>

                <div
                    className={
                        wide ? 'min-w-0 flex-1' : 'min-w-0 flex-1 lg:max-w-3xl'
                    }
                >
                    <div className="space-y-4">{children}</div>
                </div>
            </div>
        </div>
    );
}
