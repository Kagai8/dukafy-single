import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface RichOption {
  value: string | number;
  label: string;
  subtitle?: string;
  meta?: React.ReactNode;
  disabled?: boolean;
}

interface RichComboboxProps {
  options: RichOption[];
  value?: string | number | null;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  disabled?: boolean;
  className?: string;
  icon?: React.ReactNode;
  id?: string;
}

export function RichCombobox({
  options,
  value,
  onChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyLabel = "Nothing matches that search.",
  disabled = false,
  className,
  icon,
  id,
}: RichComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const selected = options.find((option) => String(option.value) === String(value));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-xl border border-input/80 bg-background px-3 py-2.5 text-left text-sm shadow-xs transition-colors",
            "hover:border-border focus:border-ring focus:ring-[3px] focus:ring-ring/15 focus:outline-none",
            "disabled:cursor-not-allowed disabled:opacity-50",
            !selected && "text-muted-foreground",
            className
          )}
        >
          {icon ? <span className="shrink-0 text-muted-foreground">{icon}</span> : null}
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate font-medium", !selected && "font-normal")}>
              {selected ? selected.label : placeholder}
            </span>
            {selected?.subtitle ? (
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{selected.subtitle}</span>
            ) : null}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground/70" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[260px] p-0" align="start">
        <Command
          filter={(itemValue, search) => {
            return itemValue.toLowerCase().includes(search.toLowerCase().trim()) ? 1 : 0;
          }}
        >
          <div className="[&_[cmdk-input-wrapper]]:h-11 [&_[cmdk-input-wrapper]]:gap-2 [&_[cmdk-input-wrapper]]:px-3 [&_[cmdk-input-wrapper]_svg]:size-3.5">
            <CommandInput
              placeholder={searchPlaceholder}
              className="h-11 text-[13px]"
            />
          </div>
          <CommandList className="max-h-72 p-1.5">
            <CommandEmpty className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</CommandEmpty>
            <CommandGroup className="p-0">
              {options.map((option) => {
                const isSelected = String(option.value) === String(value);
                return (
                  <CommandItem
                    key={option.value}
                    value={`${option.label} ${option.subtitle ?? ""}`.trim()}
                    disabled={option.disabled}
                    onSelect={() => {
                      onChange(String(option.value));
                      setOpen(false);
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2",
                      isSelected && "bg-accent"
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{option.label}</span>
                      {option.subtitle ? (
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{option.subtitle}</span>
                      ) : null}
                    </span>
                    {option.meta ? <span className="shrink-0 text-xs text-muted-foreground">{option.meta}</span> : null}
                    <Check className={cn("h-4 w-4 shrink-0 text-primary", isSelected ? "opacity-100" : "opacity-0")} />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}