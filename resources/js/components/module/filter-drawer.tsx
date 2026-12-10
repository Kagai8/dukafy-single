import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';

export type FilterField =
    | {
          type: 'select';
          key: string;
          label: string;
          options: { label: string; value: string }[];
          placeholder?: string;
      }
    | {
          type: 'segmented';
          key: string;
          label: string;
          options: { label: string; value: string }[];
      }
    | {
          type: 'text';
          key: string;
          label: string;
          placeholder?: string;
      }
    | {
          type: 'range';
          label: string;
          fromKey: string;
          toKey: string;
          prefix?: string;
      }
    | {
          type: 'date-range';
          label: string;
          fromKey: string;
          toKey: string;
      };

export type FilterValues = Record<string, string>;

interface FilterDrawerProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: string;
    fields: FilterField[];
    value: FilterValues;
    onApply: (values: FilterValues) => void;
    onClear: () => void;
}

const labelClass =
    'text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase';

export function FilterDrawer({
    open,
    onOpenChange,
    title,
    description,
    fields,
    value,
    onApply,
    onClear,
}: FilterDrawerProps) {
    const [draft, setDraft] = useState<FilterValues>(value);

    useEffect(() => {
        if (open) setDraft(value);
    }, [open, value]);

    useEffect(() => {
        if (!open) return;

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onOpenChange(false);
        };

        document.addEventListener('keydown', onKeyDown);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = previousOverflow;
        };
    }, [open, onOpenChange]);

    if (!open) return null;

    const setField = (key: string, next: string) => {
        setDraft((prev) => ({ ...prev, [key]: next }));
    };

    const activeCount = fields.reduce((count, field) => {
        if (field.type === 'range' || field.type === 'date-range') {
            return count + (draft[field.fromKey] || draft[field.toKey] ? 1 : 0);
        }
        return count + (draft[field.key] ? 1 : 0);
    }, 0);

    return (
        <div className="fixed inset-0 z-[60]">
            <div
                className="absolute inset-0 bg-[rgba(16,35,26,0.44)] backdrop-blur-[2px] duration-150 animate-in fade-in"
                onClick={() => onOpenChange(false)}
            />

            <aside
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className="absolute inset-y-0 right-0 flex w-full max-w-[400px] flex-col border-l border-border bg-card shadow-[0_24px_70px_-30px_rgba(16,35,26,0.45)] duration-200 animate-in slide-in-from-right"
            >
                <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4.5">
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-[16px] font-semibold tracking-tight text-foreground">
                                {title}
                            </h2>
                            {activeCount > 0 && (
                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10.5px] font-semibold text-primary tabular">
                                    {activeCount} active
                                </span>
                            )}
                        </div>
                        {description && (
                            <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                                {description}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        onClick={() => onOpenChange(false)}
                        aria-label="Close filters"
                    >
                        <X size={16} />
                    </button>
                </header>

                <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
                    {fields.map((field) => (
                        <div
                            key={
                                field.type === 'range' ||
                                field.type === 'date-range'
                                    ? field.fromKey
                                    : field.key
                            }
                            className="space-y-2"
                        >
                            <Label className={labelClass}>{field.label}</Label>

                            {field.type === 'select' && (
                                <SearchableSelect
                                    options={field.options}
                                    value={draft[field.key] || ''}
                                    onChange={(next) =>
                                        setField(field.key, String(next))
                                    }
                                    placeholder={field.placeholder || 'Any'}
                                    className="h-[38px]"
                                />
                            )}

                            {field.type === 'segmented' && (
                                <div className="flex h-[38px] overflow-hidden rounded-[10px] border border-border bg-card">
                                    {field.options.map((option) => (
                                        <button
                                            key={option.value}
                                            type="button"
                                            onClick={() =>
                                                setField(
                                                    field.key,
                                                    option.value,
                                                )
                                            }
                                            aria-pressed={
                                                (draft[field.key] || '') ===
                                                option.value
                                            }
                                            className={`h-full flex-1 border-r border-border text-[11.5px] font-semibold transition-colors last:border-r-0 ${
                                                (draft[field.key] || '') ===
                                                option.value
                                                    ? 'bg-primary text-primary-foreground'
                                                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                                            }`}
                                        >
                                            {option.label}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {field.type === 'text' && (
                                <Input
                                    className="h-[38px]"
                                    value={draft[field.key] || ''}
                                    onChange={(e) =>
                                        setField(field.key, e.target.value)
                                    }
                                    placeholder={field.placeholder}
                                />
                            )}

                            {field.type === 'range' && (
                                <div className="flex items-center gap-2">
                                    <Input
                                        type="number"
                                        inputMode="decimal"
                                        className="h-[38px]"
                                        value={draft[field.fromKey] || ''}
                                        onChange={(e) =>
                                            setField(
                                                field.fromKey,
                                                e.target.value,
                                            )
                                        }
                                        placeholder={`Min${field.prefix ? ` (${field.prefix})` : ''}`}
                                    />
                                    <span className="text-[11px] text-muted-foreground">
                                        to
                                    </span>
                                    <Input
                                        type="number"
                                        inputMode="decimal"
                                        className="h-[38px]"
                                        value={draft[field.toKey] || ''}
                                        onChange={(e) =>
                                            setField(
                                                field.toKey,
                                                e.target.value,
                                            )
                                        }
                                        placeholder={`Max${field.prefix ? ` (${field.prefix})` : ''}`}
                                    />
                                </div>
                            )}

                            {field.type === 'date-range' && (
                                <div className="grid grid-cols-2 gap-2">
                                    <Input
                                        type="date"
                                        className="h-[38px] text-[12px]"
                                        value={draft[field.fromKey] || ''}
                                        onChange={(e) =>
                                            setField(
                                                field.fromKey,
                                                e.target.value,
                                            )
                                        }
                                    />
                                    <Input
                                        type="date"
                                        className="h-[38px] text-[12px]"
                                        value={draft[field.toKey] || ''}
                                        onChange={(e) =>
                                            setField(
                                                field.toKey,
                                                e.target.value,
                                            )
                                        }
                                    />
                                </div>
                            )}
                        </div>
                    ))}
                </div>

                <footer className="flex items-center gap-2.5 border-t border-border p-4">
                    <Button
                        variant="outline"
                        className="h-10 px-4 text-[12.5px]"
                        onClick={() => {
                            setDraft({});
                            onClear();
                            onOpenChange(false);
                        }}
                    >
                        Clear all
                    </Button>
                    <Button
                        className="h-10 flex-1 text-[12.5px] font-semibold"
                        onClick={() => {
                            onApply(draft);
                            onOpenChange(false);
                        }}
                    >
                        Apply filters
                    </Button>
                </footer>
            </aside>
        </div>
    );
}
