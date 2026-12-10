import { router, usePage } from '@inertiajs/react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck, CircleDot, Inbox, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { route } from 'ziggy-js';

interface NotificationItem {
    id: string;
    title: string;
    message: string;
    time: string;
    read: boolean;
    action_url?: string | null;
}

export default function NotificationBell() {
    const { notifications } = usePage<{
        notifications?: NotificationItem[];
    }>().props;

    const items = notifications ?? [];
    const unreadCount = items.filter((item) => !item.read).length;

    const [isOpen, setIsOpen] = useState(false);
    const [markingAll, setMarkingAll] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        const handlePointerDown = (event: MouseEvent) => {
            if (
                dropdownRef.current &&
                !dropdownRef.current.contains(event.target as Node)
            ) {
                setIsOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const openItem = (item: NotificationItem) => {
        setIsOpen(false);

        if (!item.read) {
            router.post(
                route('notifications.read', item.id),
                {},
                {
                    preserveScroll: true,
                    preserveState: true,
                    onSuccess: () =>
                        item.action_url && router.get(item.action_url),
                },
            );
        } else if (item.action_url) {
            router.get(item.action_url);
        }
    };

    const markAllRead = () => {
        if (unreadCount === 0) {
            return;
        }

        setMarkingAll(true);
        router.post(
            route('notifications.read-all'),
            {},
            {
                preserveScroll: true,
                preserveState: true,
                onFinish: () => setMarkingAll(false),
            },
        );
    };

    return (
        <div ref={dropdownRef}>
            <button
                type="button"
                onClick={() => setIsOpen((prev) => !prev)}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                aria-label={
                    unreadCount > 0
                        ? `Notifications, ${unreadCount} unread`
                        : 'Notifications'
                }
                aria-haspopup="true"
                aria-expanded={isOpen}
            >
                <Bell className="h-[18px] w-[18px]" />
                {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.97 }}
                        transition={{ duration: 0.16, ease: 'easeOut' }}
                        className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl shadow-black/5"
                    >
                        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                            <div className="flex items-center gap-2">
                                <h3 className="text-[13px] font-semibold text-foreground">
                                    Notifications
                                </h3>
                                {unreadCount > 0 && (
                                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-secondary-foreground tabular">
                                        {unreadCount} new
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                aria-label="Close notifications"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="max-h-[380px] overflow-y-auto">
                            {items.length > 0 ? (
                                items.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => openItem(item)}
                                        className={`flex w-full items-start gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60 ${
                                            item.read ? '' : 'bg-secondary/40'
                                        }`}
                                    >
                                        <span
                                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                                                item.read
                                                    ? 'bg-muted text-muted-foreground'
                                                    : 'bg-secondary text-primary'
                                            }`}
                                        >
                                            <CircleDot className="h-3.5 w-3.5" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span
                                                className={`block text-[12.5px] leading-snug ${
                                                    item.read
                                                        ? 'font-medium text-foreground/80'
                                                        : 'font-semibold text-foreground'
                                                }`}
                                            >
                                                {item.title}
                                            </span>
                                            <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-muted-foreground">
                                                {item.message}
                                            </span>
                                            <span className="mt-1 block text-[10px] text-muted-foreground/80">
                                                {item.time}
                                            </span>
                                        </span>
                                    </button>
                                ))
                            ) : (
                                <div className="flex flex-col items-center px-6 py-10 text-center">
                                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground/60">
                                        <Inbox className="h-5 w-5" />
                                    </span>
                                    <p className="mt-3 text-[13px] font-medium text-foreground">
                                        You're all caught up
                                    </p>
                                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                        Stock alerts and approvals will show up
                                        here.
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/40 px-3 py-2">
                            <span className="pl-1 text-[10.5px] text-muted-foreground">
                                Latest 10 notifications
                            </span>
                            <button
                                type="button"
                                onClick={markAllRead}
                                disabled={unreadCount === 0 || markingAll}
                                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-semibold text-primary transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-70"
                            >
                                <CheckCheck className="h-3.5 w-3.5" />
                                {markingAll ? 'Marking…' : 'Mark all read'}
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
