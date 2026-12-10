import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Bookmark, Check, Trash2 } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';

export type ViewQuery = Record<string, string>;

interface SavedView {
    id: string;
    name: string;
    query: ViewQuery;
}

interface SavedViewsProps {
    moduleKey: string;
    currentQuery: ViewQuery;
    onApply: (query: ViewQuery) => void;
    presets?: { name: string; query: ViewQuery }[];
}

const IGNORED_KEYS = ['page', 'perPage'];

function normalizeQuery(query: ViewQuery): ViewQuery {
    return Object.entries(query).reduce<ViewQuery>((acc, [key, value]) => {
        if (IGNORED_KEYS.includes(key)) return acc;
        if (value === undefined || value === null || value === '') return acc;
        acc[key] = String(value);
        return acc;
    }, {});
}

function storageKey(moduleKey: string) {
    return `dukafy.saved-views.${moduleKey}`;
}

function readViews(moduleKey: string): SavedView[] {
    try {
        const raw = localStorage.getItem(storageKey(moduleKey));
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeViews(moduleKey: string, views: SavedView[]) {
    try {
        localStorage.setItem(storageKey(moduleKey), JSON.stringify(views));
    } catch {
        // Storage can be unavailable (private mode); views simply won't persist.
    }
}

function queriesMatch(a: ViewQuery, b: ViewQuery) {
    const left = normalizeQuery(a);
    const right = normalizeQuery(b);
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of keys) {
        if ((left[key] ?? '') !== (right[key] ?? '')) return false;
    }
    return true;
}

export function SavedViews({
    moduleKey,
    currentQuery,
    onApply,
    presets = [],
}: SavedViewsProps) {
    const [views, setViews] = useState<SavedView[]>(() => readViews(moduleKey));
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [name, setName] = useState('');

    const activeView = useMemo(
        () =>
            views.find((view) => queriesMatch(view.query, currentQuery)) ??
            presets.find((preset) => queriesMatch(preset.query, currentQuery)),
        [views, presets, currentQuery],
    );

    const persist = (next: SavedView[]) => {
        setViews(next);
        writeViews(moduleKey, next);
    };

    const handleSave = (event: FormEvent) => {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;

        const view: SavedView = {
            id:
                typeof crypto !== 'undefined' && 'randomUUID' in crypto
                    ? crypto.randomUUID()
                    : String(Date.now()),
            name: trimmed,
            query: normalizeQuery(currentQuery),
        };

        persist([...views, view]);
        setSaving(false);
        setName('');
    };

    const handleDelete = (id: string) => {
        persist(views.filter((view) => view.id !== id));
    };

    const apply = (query: ViewQuery) => {
        setOpen(false);
        onApply(query);
    };

    return (
        <>
            <DropdownMenu open={open} onOpenChange={setOpen}>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="outline"
                        className="h-9 shrink-0 px-3 text-[12.5px]"
                    >
                        <Bookmark size={16} />
                        <span className="max-w-[8rem] truncate">
                            {activeView ? activeView.name : 'Views'}
                        </span>
                        {views.length > 0 && (
                            <span className="ml-0.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular">
                                {views.length}
                            </span>
                        )}
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64">
                    {presets.length > 0 && (
                        <>
                            <DropdownMenuLabel>Quick views</DropdownMenuLabel>
                            {presets.map((preset) => {
                                const isActive =
                                    activeView?.name === preset.name;
                                return (
                                    <DropdownMenuItem
                                        key={preset.name}
                                        className="cursor-pointer"
                                        onSelect={() => apply(preset.query)}
                                    >
                                        <span className="flex-1">
                                            {preset.name}
                                        </span>
                                        {isActive && (
                                            <Check
                                                size={14}
                                                className="text-primary"
                                            />
                                        )}
                                    </DropdownMenuItem>
                                );
                            })}
                            <DropdownMenuSeparator />
                        </>
                    )}

                    <DropdownMenuLabel>Saved views</DropdownMenuLabel>
                    {views.length === 0 && (
                        <p className="px-2 py-1.5 text-xs text-muted-foreground">
                            No saved views yet. Filter the list, then save it
                            here.
                        </p>
                    )}
                    {views.map((view) => {
                        const isActive = activeView?.name === view.name;
                        return (
                            <div
                                key={view.id}
                                className="flex items-center gap-1 rounded-sm px-1"
                            >
                                <button
                                    type="button"
                                    className="flex flex-1 items-center gap-2 rounded-sm px-1.5 py-1.5 text-left text-sm text-foreground hover:bg-muted"
                                    onClick={() => apply(view.query)}
                                >
                                    <span className="min-w-0 flex-1 truncate">
                                        {view.name}
                                    </span>
                                    {isActive && (
                                        <Check
                                            size={14}
                                            className="shrink-0 text-primary"
                                        />
                                    )}
                                </button>
                                <button
                                    type="button"
                                    aria-label={`Delete ${view.name}`}
                                    className="rounded-sm p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                    onClick={() => handleDelete(view.id)}
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        );
                    })}

                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        className="cursor-pointer"
                        onSelect={(event) => {
                            event.preventDefault();
                            setOpen(false);
                            setName(`View ${views.length + 1}`);
                            setSaving(true);
                        }}
                    >
                        Save current view…
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>

            <Dialog open={saving} onOpenChange={setSaving}>
                <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[420px]">
                    <form onSubmit={handleSave}>
                        <DialogHeader className="space-y-1 border-b border-border px-6 py-5 text-left">
                            <DialogTitle className="text-[17px] leading-tight font-semibold tracking-tight">
                                Save current view
                            </DialogTitle>
                            <DialogDescription className="text-[12px] leading-relaxed">
                                Branch the current search and filters for
                                one-click access later.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="px-6 py-5">
                            <Input
                                autoFocus
                                value={name}
                                onChange={(event) =>
                                    setName(event.target.value)
                                }
                                placeholder="e.g. Low stock in Nairobi"
                                className="h-10 text-[13px]"
                                maxLength={40}
                            />
                        </div>
                        <DialogFooter className="border-t border-border px-6 py-4">
                            <DialogClose asChild>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9 px-4 text-[12.5px]"
                                >
                                    Cancel
                                </Button>
                            </DialogClose>
                            <Button
                                type="submit"
                                className="h-9 px-4 text-[12.5px] font-semibold"
                                disabled={!name.trim()}
                            >
                                Save view
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
