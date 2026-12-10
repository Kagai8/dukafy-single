import { cn } from '@/lib/utils';
import { FileSearch, X } from 'lucide-react';

interface SearchFieldProps {
    value: string;
    onChange: (value: string) => void;
    onClear?: () => void;
    placeholder: string;
    className?: string;
}

export function SearchField({
    value,
    onChange,
    onClear,
    placeholder,
    className,
}: SearchFieldProps) {
    return (
        <div
            className={cn(
                'flex min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-input/80 px-2.5 py-1.5 sm:max-w-[280px]',
                className,
            )}
        >
            <FileSearch className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
            <input
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                className="w-full bg-transparent text-[12px] outline-none placeholder:text-muted-foreground/70"
            />
            {value && (
                <button
                    type="button"
                    onClick={() => {
                        onChange('');
                        onClear?.();
                    }}
                    aria-label="Clear search"
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
                >
                    <X className="h-3 w-3" />
                </button>
            )}
        </div>
    );
}
