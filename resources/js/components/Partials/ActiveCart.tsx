/* eslint-disable @typescript-eslint/no-explicit-any */
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatMoney, formatQuantity, formatTime } from '@/lib/format';
import {
    computeTax,
    FALLBACK_TAX_SETTINGS,
    type TaxClassOption,
    type TaxSettings,
} from '@/lib/tax';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import {
    Banknote,
    Check,
    ChevronDown,
    CreditCard,
    FileClock,
    Heart,
    Minus,
    PauseCircle,
    Play,
    Plus,
    Scale,
    Search,
    ShoppingBasket,
    Smartphone,
    Split,
    Tags,
    Trash2,
    Truck,
    UserRound,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

type TenderMethod = 'cash' | 'mpesa' | 'card' | 'split';

interface CheckoutPreset {
    method: TenderMethod;
    tendered?: number;
}

interface Props {
    cart: any[];
    customers: any[];
    selectedCustomer: any;
    defaultCustomer?: any;
    setCustomer: (customer: any) => void;
    updateQty: (id: number, delta: number) => void;
    updateSerials?: (id: number, serials: string[]) => void;
    updatePrice: (id: number, newPrice: number, type: string) => void;
    onToggleAddon?: (id: number, addon: any) => void;
    onEditWeight?: (item: any) => void;
    total: number;
    onCheckout: (preset?: CheckoutPreset) => void;
    onPark: () => void;
    onClear: () => void;
    parkedSales?: any[];
    onResume?: (sale: any) => void;
    onFocusSearch?: () => void;
    onShowFavourites?: () => void;
    tax?: TaxSettings;
    taxClasses?: TaxClassOption[];
    delivery?: DeliveryDraft;
    onDeliveryChange?: (next: DeliveryDraft) => void;
}

export interface DeliveryDraft {
    enabled: boolean;
    address: string;
    contactName: string;
    contactPhone: string;
    scheduledFor: string;
}

interface PriceTier {
    key: string;
    label: string;
    value: number | null;
}

export default function ActiveCart({
    cart,
    customers,
    selectedCustomer,
    defaultCustomer,
    setCustomer,
    updateQty,
    updateSerials,
    updatePrice,
    onToggleAddon,
    onEditWeight,
    total,
    onCheckout,
    onPark,
    onClear,
    parkedSales = [],
    onResume,
    onFocusSearch,
    onShowFavourites,
    tax = FALLBACK_TAX_SETTINGS,
    taxClasses = [],
    delivery,
    onDeliveryChange,
}: Props) {
    const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);
    const [customerQuery, setCustomerQuery] = useState('');
    const [activeTab, setActiveTab] = useState<'current' | 'held'>('current');
    const [tender, setTender] = useState<TenderMethod>('cash');
    const [cashGiven, setCashGiven] = useState<number | null>(null);
    const sharedMethods = usePage<{
        paymentMethods?: { methods?: string[] };
    }>().props.paymentMethods;
    const cardAvailable = sharedMethods?.methods?.includes('card') ?? false;
    const searchInputRef = useRef<HTMLInputElement>(null);

    const [editingItem, setEditingItem] = useState<any | null>(null);
    const [manualPrice, setManualPrice] = useState('');
    const [addonItem, setAddonItem] = useState<any | null>(null);

    const addonSum = (item: any) =>
        (Array.isArray(item.addons) ? item.addons : []).reduce(
            (sum: number, addon: any) => sum + Number(addon?.price || 0),
            0,
        );

    const unitWithExtras = (item: any) =>
        Number(item.price || 0) + addonSum(item);

    const addonOptions = (item: any) =>
        Array.isArray(item?.addon_options) ? item.addon_options : [];

    const hasAddon = (item: any, id: number) =>
        (Array.isArray(item?.addons) ? item.addons : []).some(
            (addon: any) => Number(addon.id) === Number(id),
        );

    const addonTarget = addonItem
        ? (cart.find((row: any) => row.id === addonItem.id) ?? addonItem)
        : null;

    useEffect(() => {
        setCashGiven(null);
    }, [total]);

    const denominations = useMemo(() => {
        if (tender !== 'cash' || total <= 0) return [];

        const exact = Math.ceil(total);
        const next500 = Math.ceil(total / 500) * 500;
        const next1000 = Math.ceil(total / 1000) * 1000;
        const unique = new Set<number>([exact]);

        [next500, next500 + 500, next1000, next1000 + 1000].forEach((value) => {
            if (value > total) unique.add(value);
        });

        return [...unique].sort((a, b) => a - b).slice(0, 4);
    }, [tender, total]);

    const changePreview =
        tender === 'cash' && cashGiven && cashGiven > total
            ? cashGiven - total
            : 0;

    const tenderOptions = useMemo(() => {
        const options: Array<{
            id: TenderMethod;
            label: string;
            icon: typeof Banknote;
        }> = [
            { id: 'cash', label: 'Cash', icon: Banknote },
            { id: 'mpesa', label: 'M-Pesa', icon: Smartphone },
        ];

        if (cardAvailable) {
            options.push({ id: 'card', label: 'Card', icon: CreditCard });
        }

        options.push({ id: 'split', label: 'Split', icon: Split });

        return options;
    }, [cardAvailable]);

    const handlePay = () =>
        onCheckout({
            method: tender,
            tendered: tender === 'cash' && cashGiven ? cashGiven : undefined,
        });

    useEffect(() => {
        if (isSearchingCustomer) searchInputRef.current?.focus();
    }, [isSearchingCustomer]);

    const filteredCustomers = useMemo(() => {
        const query = customerQuery.trim().toLowerCase();
        const pool = defaultCustomer
            ? [
                  defaultCustomer,
                  ...customers.filter((c: any) => c.id !== defaultCustomer.id),
              ]
            : customers;

        if (!query) return pool.slice(0, 8);

        return pool
            .filter(
                (c: any) =>
                    c.name?.toLowerCase().includes(query) ||
                    c.phone?.includes(query) ||
                    c.number?.includes(query),
            )
            .slice(0, 8);
    }, [customers, customerQuery, defaultCustomer]);

    const lineTax = (item: any) =>
        tax.enabled
            ? computeTax(unitWithExtras(item), {
                  class: item.tax_class,
                  defaultClass: tax.default_class,
                  inclusive: tax.prices_include_tax,
                  quantity: item.qty,
                  classes: taxClasses,
              })
            : null;

    const lineGross = (item: any) =>
        lineTax(item)?.gross ?? unitWithExtras(item) * item.qty;

    const taxTotal = useMemo(
        () =>
            tax.enabled
                ? Math.round(
                      cart.reduce(
                          (sum, item) => sum + (lineTax(item)?.tax ?? 0),
                          0,
                      ) * 100,
                  ) / 100
                : 0,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [cart, tax, taxClasses],
    );

    const pickCustomer = (customer: any) => {
        setCustomer(customer);
        setIsSearchingCustomer(false);
        setCustomerQuery('');
    };

    const openPriceEditor = (item: any) => {
        setEditingItem(item);
        setManualPrice(String(item.price ?? ''));
    };

    const applyTier = (price: number | null, type: string) => {
        if (!editingItem || price === null) return;
        updatePrice(editingItem.id, price, type);
        setEditingItem(null);
    };

    const tiers: PriceTier[] = editingItem
        ? [
              {
                  key: 'retail',
                  label: editingItem.offer
                      ? `Retail (${editingItem.offer.value_label})`
                      : 'Retail',
                  value: editingItem.offer
                      ? editingItem.offer.price
                      : (editingItem.retail_price ?? null),
              },
              {
                  key: 'wholesale',
                  label: 'Wholesale',
                  value: editingItem.wholesale_price || null,
              },
              {
                  key: 'special',
                  label: 'Special',
                  value: editingItem.special_price || null,
              },
          ]
        : [];

    return (
        <div className="relative flex h-full min-w-0 flex-col bg-card">
            {/* ============ CUSTOMER ============ */}
            <div className="relative z-20 shrink-0 border-b border-border p-3">
                {isSearchingCustomer ? (
                    <div className="relative">
                        <div className="flex items-center gap-2">
                            <div className="relative flex-1">
                                <Search
                                    size={15}
                                    className="absolute top-3 left-3 text-muted-foreground"
                                />
                                <Input
                                    ref={searchInputRef}
                                    value={customerQuery}
                                    onChange={(e) =>
                                        setCustomerQuery(e.target.value)
                                    }
                                    placeholder="Search name or phone…"
                                    className="h-10 rounded-lg border-border bg-secondary/40 pl-9 text-[13px] focus-visible:ring-primary/30"
                                />
                            </div>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-10 w-10 rounded-lg text-muted-foreground"
                                onClick={() => setIsSearchingCustomer(false)}
                            >
                                <X size={17} />
                            </Button>
                        </div>

                        <div className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-border bg-card shadow-lg">
                            {filteredCustomers.length === 0 ? (
                                <p className="px-4 py-6 text-center text-[12px] text-muted-foreground">
                                    No customer matches “{customerQuery}”.
                                </p>
                            ) : (
                                filteredCustomers.map((c: any) => {
                                    const isWalkIn =
                                        c.id === defaultCustomer?.id;
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => pickCustomer(c)}
                                            className="flex w-full items-center justify-between gap-3 border-b border-border/60 px-3 py-2.5 text-left transition-colors last:border-0 hover:bg-secondary/60"
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-[13px] font-semibold">
                                                    {c.name}
                                                </span>
                                                <span className="block truncate text-[11px] text-muted-foreground">
                                                    {isWalkIn
                                                        ? 'Default walk-in customer'
                                                        : c.phone ||
                                                          c.number ||
                                                          'No phone'}
                                                </span>
                                            </span>
                                            {!isWalkIn &&
                                                Number(c.credit_limit) > 0 && (
                                                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                                        Credit{' '}
                                                        {formatMoney(
                                                            c.available_credit,
                                                        )}
                                                    </span>
                                                )}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => setIsSearchingCustomer(true)}
                        className="flex w-full items-center gap-3 rounded-lg border border-border bg-secondary/30 p-2 text-left transition-colors hover:bg-secondary/60"
                    >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <UserRound size={18} />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold">
                                {selectedCustomer?.name || 'Walk-In Customer'}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                                {selectedCustomer
                                    ? `Credit ${formatMoney(selectedCustomer.available_credit)} · ${selectedCustomer.loyalty_points || 0} pts`
                                    : 'Tap to attach a customer'}
                            </span>
                        </span>
                        <ChevronDown
                            size={15}
                            className="shrink-0 text-muted-foreground"
                        />
                    </button>
                )}
            </div>

            {/* ============ DELIVERY ============ */}
            {delivery && onDeliveryChange && (
                <div className="shrink-0 border-b border-border px-3 py-2">
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-[12px] font-semibold text-foreground">
                            <Truck size={14} className="text-primary" />
                            Deliver to customer
                        </span>
                        <input
                            type="checkbox"
                            checked={delivery.enabled}
                            onChange={(e) =>
                                onDeliveryChange({
                                    ...delivery,
                                    enabled: e.target.checked,
                                })
                            }
                            className="h-4 w-4 accent-primary"
                        />
                    </label>

                    {delivery.enabled && (
                        <div className="mt-2 space-y-1.5">
                            <Input
                                value={delivery.address}
                                onChange={(e) =>
                                    onDeliveryChange({
                                        ...delivery,
                                        address: e.target.value,
                                    })
                                }
                                placeholder="Delivery address *"
                                className="h-9 rounded-lg border-border bg-secondary/40 text-[12px]"
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                                <Input
                                    value={delivery.contactName}
                                    onChange={(e) =>
                                        onDeliveryChange({
                                            ...delivery,
                                            contactName: e.target.value,
                                        })
                                    }
                                    placeholder="Contact name"
                                    className="h-9 rounded-lg border-border bg-secondary/40 text-[12px]"
                                />
                                <Input
                                    value={delivery.contactPhone}
                                    onChange={(e) =>
                                        onDeliveryChange({
                                            ...delivery,
                                            contactPhone: e.target.value,
                                        })
                                    }
                                    placeholder="Phone"
                                    className="h-9 rounded-lg border-border bg-secondary/40 text-[12px]"
                                />
                            </div>
                            <Input
                                type="date"
                                value={delivery.scheduledFor}
                                onChange={(e) =>
                                    onDeliveryChange({
                                        ...delivery,
                                        scheduledFor: e.target.value,
                                    })
                                }
                                className="h-9 rounded-lg border-border bg-secondary/40 text-[12px]"
                            />
                            <p className="text-[10.5px] text-muted-foreground">
                                Stock is deducted at checkout; this only adds a
                                delivery load for pick, pack and dispatch.
                            </p>
                        </div>
                    )}
                </div>
            )}

            {/* ============ TABS ============ */}
            <div className="flex shrink-0 gap-1 border-b border-border p-2">
                <button
                    type="button"
                    onClick={() => setActiveTab('current')}
                    className={cn(
                        'flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-[12px] font-semibold transition-colors',
                        activeTab === 'current'
                            ? 'bg-primary/10 text-primary'
                            : 'text-muted-foreground hover:bg-secondary/60',
                    )}
                >
                    Current sale
                    {cart.length > 0 && (
                        <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground tabular">
                            {cart.length}
                        </span>
                    )}
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('held')}
                    className={cn(
                        'flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-[12px] font-semibold transition-colors',
                        activeTab === 'held'
                            ? 'bg-primary/10 text-primary'
                            : 'text-muted-foreground hover:bg-secondary/60',
                    )}
                >
                    Held bills
                    <span className="rounded-full bg-secondary px-1.5 text-[10px] font-semibold text-muted-foreground tabular">
                        {parkedSales.length}
                    </span>
                </button>
            </div>

            {/* ============ CONTENT ============ */}
            <div className="relative flex-1 space-y-1.5 overflow-y-auto p-2">
                {activeTab === 'current' &&
                    (cart.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center select-none">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary/60 text-muted-foreground">
                                <ShoppingBasket size={22} />
                            </span>
                            <p className="text-[13px] font-semibold">
                                Ticket is empty
                            </p>
                            <p className="max-w-[200px] text-[11px] text-muted-foreground">
                                Scan a barcode or tap a product to start this
                                sale.
                            </p>
                            <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                                {onShowFavourites && (
                                    <button
                                        type="button"
                                        onClick={onShowFavourites}
                                        className="flex h-7 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                    >
                                        <Heart size={11} />
                                        Favourites
                                    </button>
                                )}
                                {onFocusSearch && (
                                    <button
                                        type="button"
                                        onClick={onFocusSearch}
                                        className="flex h-7 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                    >
                                        <Search size={11} />
                                        Search
                                    </button>
                                )}
                                {parkedSales.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('held')}
                                        className="flex h-7 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                    >
                                        <FileClock size={11} />
                                        Held ({parkedSales.length})
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        cart.map((item: any) => (
                            <div key={item.id}>
                                <div className="group flex items-center gap-2 rounded-lg border border-transparent p-2.5 transition-colors hover:border-border hover:bg-secondary/40">
                                    <button
                                        type="button"
                                        onClick={() => openPriceEditor(item)}
                                        className="min-w-0 flex-1 text-left"
                                    >
                                        <span className="line-clamp-1 text-[13px] font-semibold">
                                            {item.name}
                                        </span>
                                        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                            <span className="tabular">
                                                @ KSh {formatMoney(item.price)}
                                                {item.unit_sold_by === 'measure'
                                                    ? ` / ${String(item.unit_name || 'unit').toLowerCase()}`
                                                    : ''}
                                            </span>
                                            {item.offer ? (
                                                <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-primary uppercase">
                                                    Offer{' '}
                                                    {item.offer.value_label}
                                                </span>
                                            ) : (
                                                item.priceType &&
                                                item.priceType !== 'retail' && (
                                                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-primary uppercase">
                                                        {item.priceType}
                                                    </span>
                                                )
                                            )}
                                        </span>
                                    </button>

                                    <span className="w-16 text-right text-[13px] font-semibold tabular">
                                        {formatMoney(lineGross(item))}
                                    </span>

                                    {item.unit_sold_by === 'measure' ? (
                                        <button
                                            type="button"
                                            onClick={() => onEditWeight?.(item)}
                                            title="Change weight"
                                            className="flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-semibold text-primary tabular transition-colors hover:bg-primary/5"
                                        >
                                            <Scale size={11} />
                                            {formatQuantity(item.qty)}{' '}
                                            {String(
                                                item.unit_name || 'unit',
                                            ).toLowerCase()}
                                        </button>
                                    ) : (
                                        <div className="flex items-center rounded-md border border-border bg-card">
                                            <button
                                                type="button"
                                                aria-label={`Reduce ${item.name}`}
                                                onClick={() =>
                                                    updateQty(item.id, -1)
                                                }
                                                className="flex h-7 w-7 items-center justify-center text-muted-foreground transition-colors hover:text-destructive"
                                            >
                                                <Minus size={13} />
                                            </button>
                                            <span className="w-8 text-center text-[12px] font-semibold tabular">
                                                {item.qty}
                                            </span>
                                            <button
                                                type="button"
                                                aria-label={`Add ${item.name}`}
                                                onClick={() =>
                                                    updateQty(item.id, 1)
                                                }
                                                className="flex h-7 w-7 items-center justify-center text-muted-foreground transition-colors hover:text-primary"
                                            >
                                                <Plus size={13} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                                {addonOptions(item).length > 0 && (
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5 px-2.5 pb-1">
                                        {(item.addons || []).map(
                                            (addon: any) => (
                                                <span
                                                    key={addon.id}
                                                    className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10.5px] font-semibold text-primary"
                                                >
                                                    + {addon.name}
                                                    <span className="tabular">
                                                        {formatMoney(
                                                            addon.price,
                                                        )}
                                                    </span>
                                                </span>
                                            ),
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setAddonItem(item)}
                                            className="flex h-6 items-center gap-1 rounded-full border border-border bg-card px-2 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                        >
                                            <Tags size={11} />
                                            Extras
                                        </button>
                                    </div>
                                )}
                                {item.tracks_serial && (
                                    <div className="mt-1 space-y-1 px-2.5 pb-1">
                                        {Array.from({
                                            length: Math.max(
                                                1,
                                                Math.ceil(
                                                    Number(item.qty) || 1,
                                                ),
                                            ),
                                        }).map((_, index) => (
                                            <Input
                                                key={index}
                                                value={
                                                    item.serials?.[index] ?? ''
                                                }
                                                onChange={(e) => {
                                                    const needed = Math.max(
                                                        1,
                                                        Math.ceil(
                                                            Number(item.qty) ||
                                                                1,
                                                        ),
                                                    );
                                                    const next = Array.from({
                                                        length: needed,
                                                    }).map((__, i) =>
                                                        i === index
                                                            ? e.target.value
                                                            : (item.serials?.[
                                                                  i
                                                              ] ?? ''),
                                                    );
                                                    updateSerials?.(
                                                        item.id,
                                                        next,
                                                    );
                                                }}
                                                placeholder={`Serial / IMEI ${index + 1}`}
                                                className="h-8 rounded-md border-border bg-card text-[11.5px] shadow-none"
                                            />
                                        ))}
                                        <p className="text-[10px] leading-snug text-muted-foreground">
                                            One unique serial number per unit is
                                            required at checkout.
                                        </p>
                                    </div>
                                )}
                            </div>
                        ))
                    ))}

                {activeTab === 'held' &&
                    (parkedSales.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 text-center select-none">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary/60 text-muted-foreground">
                                <FileClock size={22} />
                            </span>
                            <p className="text-[13px] font-semibold">
                                No held bills
                            </p>
                            <p className="max-w-[200px] text-[11px] text-muted-foreground">
                                Hold a sale and it will wait for you here.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2 p-0.5">
                            {parkedSales.map((sale: any) => (
                                <div
                                    key={sale.id}
                                    className="rounded-lg border border-border bg-card p-3"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="truncate font-mono text-[12px] font-semibold">
                                                {sale.receipt_number}
                                            </p>
                                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                                {formatTime(sale.created_at)} ·{' '}
                                                {sale.customer?.name ||
                                                    'Walk-In'}
                                            </p>
                                        </div>
                                        <p className="shrink-0 text-[13px] font-semibold tabular">
                                            KSh {formatMoney(sale.total_amount)}
                                        </p>
                                    </div>
                                    <div className="mt-2 flex justify-end">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onResume && onResume(sale)
                                            }
                                            className="flex h-8 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/15"
                                        >
                                            <Play
                                                size={11}
                                                fill="currentColor"
                                            />
                                            Resume bill
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ))}
            </div>

            {/* ============ TOTALS + ACTIONS ============ */}
            <div className="shrink-0 space-y-3 border-t border-border bg-card p-4">
                <div className="space-y-1.5 text-[12px]">
                    <div className="flex items-center justify-between text-muted-foreground">
                        <span>
                            {tax.enabled && taxTotal > 0
                                ? 'Subtotal (excl. tax)'
                                : 'Subtotal'}
                        </span>
                        <span className="tabular">
                            {formatMoney(
                                tax.enabled && taxTotal > 0
                                    ? total - taxTotal
                                    : total,
                            )}
                        </span>
                    </div>
                    {tax.enabled && taxTotal > 0 && (
                        <div className="flex items-center justify-between text-muted-foreground">
                            <span>
                                VAT
                                {tax.prices_include_tax ? ' (included)' : ''}
                            </span>
                            <span className="tabular">
                                {formatMoney(taxTotal)}
                            </span>
                        </div>
                    )}
                </div>

                <div className="flex items-end justify-between border-t border-border pt-2.5">
                    <span className="text-[13px] font-semibold">
                        Total payable
                    </span>
                    <span className="text-[24px] leading-none font-semibold tracking-tight tabular">
                        <span className="mr-1 text-[12px] font-medium text-muted-foreground">
                            KSh
                        </span>
                        {formatMoney(total)}
                    </span>
                </div>

                <div>
                    <span className="mb-1.5 block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                        Tender
                    </span>
                    <div
                        className={cn(
                            'grid gap-1.5',
                            tenderOptions.length === 4
                                ? 'grid-cols-4'
                                : 'grid-cols-3',
                        )}
                    >
                        {tenderOptions.map((method) => {
                            const active = tender === method.id;
                            const Icon = method.icon;

                            return (
                                <button
                                    key={method.id}
                                    type="button"
                                    onClick={() => setTender(method.id)}
                                    aria-pressed={active}
                                    className={cn(
                                        'flex h-9 items-center justify-center gap-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors',
                                        active
                                            ? 'border-primary bg-primary/10 text-primary'
                                            : 'border-border bg-card text-muted-foreground hover:bg-secondary/60',
                                    )}
                                >
                                    <Icon size={13} />
                                    {method.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {tender === 'cash' && denominations.length > 0 && (
                    <div>
                        <div className="mb-1.5 flex items-baseline justify-between">
                            <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Cash received
                            </span>
                            {changePreview > 0 && (
                                <span className="text-[10.5px] font-semibold text-primary tabular">
                                    Change KSh {formatMoney(changePreview)}
                                </span>
                            )}
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                            {denominations.map((value) => {
                                const exact = value === Math.ceil(total);
                                const active = cashGiven === value;

                                return (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() =>
                                            setCashGiven(active ? null : value)
                                        }
                                        aria-pressed={active}
                                        className={cn(
                                            'flex h-8 items-center justify-center rounded-md border text-[10.5px] font-semibold tabular transition-colors',
                                            active
                                                ? 'border-primary bg-primary/10 text-primary'
                                                : 'border-border bg-card text-muted-foreground hover:bg-secondary/60',
                                        )}
                                    >
                                        {exact ? 'Exact' : formatMoney(value)}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={onPark}
                        disabled={cart.length === 0}
                        className="h-10 rounded-lg border-border text-[12px] font-semibold"
                    >
                        <PauseCircle size={15} />
                        Hold bill
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={onClear}
                        disabled={cart.length === 0}
                        className="h-10 rounded-lg border-border text-[12px] font-semibold text-destructive hover:text-destructive"
                    >
                        <Trash2 size={15} />
                        Clear
                    </Button>
                </div>

                <Button
                    type="button"
                    onClick={handlePay}
                    disabled={cart.length === 0}
                    className="h-12 w-full rounded-lg text-[14px] font-semibold shadow-sm"
                >
                    <Banknote size={17} />
                    Pay now
                </Button>
            </div>

            {/* ============ EXTRAS EDITOR ============ */}
            <Dialog
                open={!!addonItem}
                onOpenChange={(open) => !open && setAddonItem(null)}
            >
                <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[420px]">
                    <div className="border-b border-border px-5 py-4">
                        <DialogTitle className="line-clamp-1 text-[15px] font-semibold">
                            {addonTarget?.name}
                        </DialogTitle>
                        <DialogDescription className="mt-0.5 text-[12px]">
                            Extras are charged per unit. The ingredient is
                            consumed only when the guest takes it.
                        </DialogDescription>
                    </div>

                    <div className="max-h-80 space-y-1.5 overflow-y-auto p-4">
                        {addonOptions(addonTarget ?? {}).map((addon: any) => {
                            const active = hasAddon(addonTarget, addon.id);

                            return (
                                <button
                                    key={addon.id}
                                    type="button"
                                    onClick={() =>
                                        onToggleAddon?.(addonTarget.id, addon)
                                    }
                                    aria-pressed={active}
                                    className={cn(
                                        'flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors',
                                        active
                                            ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                            : 'border-border hover:bg-secondary/50',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'flex h-5 w-5 shrink-0 items-center justify-center rounded border',
                                            active
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : 'border-border',
                                        )}
                                    >
                                        {active && <Check size={12} />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[13px] font-semibold">
                                            {addon.name}
                                        </span>
                                        <span className="block text-[11px] text-muted-foreground">
                                            +{formatMoney(addon.price)} per unit
                                            · uses{' '}
                                            {formatQuantity(addon.quantity)}{' '}
                                            {String(
                                                addon.unit || 'unit',
                                            ).toLowerCase()}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}

                        {addonOptions(addonTarget ?? {}).length === 0 && (
                            <p className="px-2 py-6 text-center text-[12px] text-muted-foreground">
                                This dish has no extras configured. Add them on
                                the Cafe / Restaurant screen.
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-between border-t border-border px-5 py-3">
                        <span className="text-[11.5px] text-muted-foreground">
                            Extras{' '}
                            <span className="font-semibold text-foreground tabular">
                                +KSh {formatMoney(addonSum(addonTarget ?? {}))}
                            </span>{' '}
                            per unit
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            className="h-9 rounded-lg px-3 text-[12px]"
                            onClick={() => setAddonItem(null)}
                        >
                            Done
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* ============ PRICE TIER EDITOR ============ */}
            <Dialog
                open={!!editingItem}
                onOpenChange={(open) => !open && setEditingItem(null)}
            >
                <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[420px]">
                    <div className="border-b border-border px-5 py-4">
                        <DialogTitle className="line-clamp-1 text-[15px] font-semibold">
                            {editingItem?.name}
                        </DialogTitle>
                        <DialogDescription className="mt-0.5 text-[12px]">
                            Choose the price tier for this line.
                        </DialogDescription>
                    </div>

                    <div className="space-y-3 p-5">
                        <div className="grid grid-cols-2 gap-2">
                            {tiers.map((tier) => {
                                const active =
                                    editingItem?.priceType === tier.key;
                                const disabled =
                                    tier.value === null ||
                                    Number(tier.value) <= 0;
                                return (
                                    <button
                                        key={tier.key}
                                        type="button"
                                        disabled={disabled}
                                        onClick={() =>
                                            applyTier(tier.value, tier.key)
                                        }
                                        className={cn(
                                            'rounded-lg border p-3 text-left transition-colors',
                                            active
                                                ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                                : 'border-border hover:bg-secondary/50',
                                            disabled &&
                                                'cursor-not-allowed opacity-50',
                                        )}
                                    >
                                        <span className="block text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                            {tier.label}
                                        </span>
                                        <span className="mt-1 block text-[15px] font-semibold tabular">
                                            {disabled
                                                ? '—'
                                                : formatMoney(tier.value)}
                                        </span>
                                    </button>
                                );
                            })}

                            <div
                                className={cn(
                                    'col-span-2 rounded-lg border p-3',
                                    editingItem?.priceType === 'manual'
                                        ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                        : 'border-border',
                                )}
                            >
                                <span className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                    <Tags size={11} />
                                    Manual price
                                </span>
                                <div className="flex items-center gap-2">
                                    <div className="relative flex-1">
                                        <span className="absolute top-3 left-3 text-[12px] font-medium text-muted-foreground">
                                            KSh
                                        </span>
                                        <Input
                                            type="number"
                                            min="0"
                                            value={manualPrice}
                                            onChange={(e) =>
                                                setManualPrice(e.target.value)
                                            }
                                            className="h-10 rounded-lg border-border pl-11 text-[13px] font-semibold tabular"
                                            placeholder="0"
                                        />
                                    </div>
                                    <Button
                                        type="button"
                                        size="icon"
                                        className="h-10 w-10 rounded-lg"
                                        onClick={() => {
                                            const price =
                                                parseFloat(manualPrice);
                                            if (!Number.isNaN(price)) {
                                                applyTier(price, 'manual');
                                            }
                                        }}
                                    >
                                        <Check size={16} />
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="ghost"
                            className="h-9 rounded-lg px-2.5 text-[12px] font-semibold text-destructive hover:text-destructive"
                            onClick={() => {
                                updateQty(editingItem.id, -9999);
                                setEditingItem(null);
                            }}
                        >
                            <Trash2 size={14} />
                            Remove item
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            className="h-9 rounded-lg px-3 text-[12px]"
                            onClick={() => setEditingItem(null)}
                        >
                            Close
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
