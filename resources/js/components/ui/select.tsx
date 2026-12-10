import * as React from "react"
import * as SelectPrimitive from "@radix-ui/react-select"
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react"

import { cn } from "@/lib/utils"

function Select({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />
}

function SelectGroup({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />
}

function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />
}

const SelectFilterContext = React.createContext<{
  query: string
  register: () => void
  unregister: () => void
} | null>(null)

/** Flatten an item's rendered children to the text the user actually sees. */
function itemText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(itemText).join(" ")
  if (React.isValidElement(node)) {
    return itemText((node.props as { children?: React.ReactNode }).children)
  }
  return ""
}

function SelectTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(
        "border-border data-[placeholder]:text-muted-foreground [&_svg:not([class*='text-'])]:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive flex h-9 w-full items-center justify-between rounded-[10px] border bg-card px-3 py-2 text-sm shadow-none transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&>span]:line-clamp-1",
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="size-4 opacity-50" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  position = "popper",
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  const [query, setQuery] = React.useState("")
  const [matchCount, setMatchCount] = React.useState(0)
  const searchRef = React.useRef<HTMLInputElement>(null)
  const openedAt = React.useRef(Date.now())
  const userMoved = React.useRef(false)

  // Radix focuses the selected item (or the listbox) on open. Hand the first
  // focus inside the popup to the filter so typing searches immediately, but
  // step back as soon as the user starts navigating the list themselves.
  const claimFocus = React.useCallback(() => {
    if (userMoved.current || Date.now() - openedAt.current > 500) return
    if (searchRef.current && document.activeElement !== searchRef.current) {
      searchRef.current.focus()
    }
  }, [])

  React.useEffect(() => {
    const timer = window.setTimeout(claimFocus, 80)
    return () => window.clearTimeout(timer)
  }, [claimFocus])

  const register = React.useCallback(() => setMatchCount((count) => count + 1), [])
  const unregister = React.useCallback(() => setMatchCount((count) => Math.max(0, count - 1)), [])

  const filter = React.useMemo(
    () => ({ query, register, unregister }),
    [query, register, unregister]
  )

  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        onFocusCapture={claimFocus}
        onPointerDownCapture={() => {
          userMoved.current = true
        }}
        onKeyDownCapture={(event) => {
          // Typing anywhere in the popup should feed the filter, even if
          // Radix put initial focus on an option instead of the search box.
          if (
            event.key.length === 1 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            event.target !== searchRef.current
          ) {
            event.preventDefault()
            event.stopPropagation()
            userMoved.current = true
            setQuery((current) => current + event.key)
            searchRef.current?.focus()
            return
          }
          if (
            event.key.startsWith("Arrow") ||
            event.key === "Home" ||
            event.key === "End" ||
            event.key === "PageUp" ||
            event.key === "PageDown" ||
            event.key === "Enter" ||
            event.key === "Tab" ||
            event.key === "Escape"
          ) {
            userMoved.current = true
          }
        }}
        className={cn(
          "bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-[10px] border border-border shadow-[0_24px_70px_-30px_rgba(16,35,26,0.45)]",
          position === "popper" &&
            "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
          className
        )}
        position={position}
        {...props}
      >
        <div className="sticky top-0 z-10 border-b border-border bg-popover p-1.5">
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search…"
            aria-label="Search options"
            autoComplete="off"
            className="h-8 w-full rounded-md border border-border bg-transparent px-2 text-[12.5px] outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/20"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                // Let Radix take the highlighted option, but never submit the
                // surrounding form from the filter field.
                event.preventDefault()
                return
              }
              if (
                event.key === "Escape" ||
                event.key === "Tab" ||
                event.key.startsWith("Arrow")
              ) {
                return
              }
              // Keep printable keys in the field instead of letting the
              // select's type-ahead jump the highlight around.
              event.stopPropagation()
            }}
          />
        </div>
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          className={cn(
            "p-1",
            position === "popper" &&
              "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)] scroll-my-1"
          )}
        >
          <SelectFilterContext.Provider value={filter}>
            {children}
          </SelectFilterContext.Provider>
          {query.trim() !== "" && matchCount === 0 && (
            <div className="px-2 py-3 text-center text-[12px] text-muted-foreground">
              No matches
            </div>
          )}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn("px-2 py-1.5 text-sm font-medium", className)}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  const filter = React.useContext(SelectFilterContext)
  const query = filter?.query.trim().toLowerCase() ?? ""
  const visible = query === "" || itemText(children).toLowerCase().includes(query)

  const register = filter?.register
  const unregister = filter?.unregister

  React.useEffect(() => {
    if (!register || !unregister || !visible) return
    register()
    return () => unregister()
  }, [register, unregister, visible])

  if (!visible) return null

  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "focus:bg-accent focus:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <span className="absolute right-2 flex size-3.5 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("bg-border pointer-events-none -mx-1 my-1 h-px", className)}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "flex cursor-default items-center justify-center py-1",
        className
      )}
      {...props}
    >
      <ChevronUpIcon className="size-4" />
    </SelectPrimitive.ScrollUpButton>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "flex cursor-default items-center justify-center py-1",
        className
      )}
      {...props}
    >
      <ChevronDownIcon className="size-4" />
    </SelectPrimitive.ScrollDownButton>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
