/* eslint-disable @typescript-eslint/no-explicit-any */
import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import ActiveCart, {
    type DeliveryDraft,
} from '@/components/Partials/ActiveCart';
import CategoryTabs from '@/components/Partials/CategoryTabs';
import ClearCartModal from '@/components/Partials/ClearCartModal';
import CloseRegisterModal from '@/components/Partials/CloseRegisterModal';
import OpenRegisterModal from '@/components/Partials/OpenRegisterModal';
import PosFavourites from '@/components/Partials/PosFavourites';
import PosPaymentModal from '@/components/Partials/PosPaymentModal';
import ProductGrid from '@/components/Partials/ProductGrid';
import { ReceiptTemplate } from '@/components/Partials/ReceiptTemplate';
import WeightDialog from '@/components/Partials/WeightDialog';
import { SuccessSheet } from '@/components/success-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePosFavourites } from '@/hooks/use-pos-favourites';
import { triggerCashDrawer } from '@/lib/cash-drawer';
import { formatMoney, formatQuantity } from '@/lib/format';
import {
    computeTax,
    FALLBACK_TAX_SETTINGS,
    type TaxClassOption,
    type TaxSettings,
} from '@/lib/tax';
import { cn } from '@/lib/utils';
import { decodeWeighCode } from '@/lib/weigh-code';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    ChevronLeft,
    ChevronRight,
    Home,
    LayoutGrid,
    Package,
    PauseCircle,
    Search,
    ShoppingBasket,
    Store,
    UtensilsCrossed,
    Wand2,
    Wifi,
    WifiOff,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReactToPrint } from 'react-to-print';
import { route } from 'ziggy-js';

interface Props {
    initialProducts: any[];
    favourites?: any[];
    categories: any[];
    customers: any[];
    activeSession: any;
    defaultCustomer: any;
    parkedSales: any[];
    company: any;
    tax?: TaxSettings;
    taxClasses?: TaxClassOption[];
}

type TenderMethod = 'cash' | 'mpesa' | 'card' | 'split';

interface PaymentPreset {
    method: TenderMethod;
    tendered?: number;
}

const addonTotal = (item: any) =>
    (Array.isArray(item?.addons) ? item.addons : []).reduce(
        (sum: number, addon: any) => sum + Number(addon?.price || 0),
        0,
    );

const unitPriceWithExtras = (item: any) =>
    Number(item.price || 0) + addonTotal(item);

export default function PosIndex({
    initialProducts,
    favourites = [],
    categories,
    customers,
    activeSession,
    defaultCustomer,
    parkedSales = [],
    company,
    tax = FALLBACK_TAX_SETTINGS,
    taxClasses = [],
}: Props) {
    const { auth, flash, weighedSales, catalogue, branding } =
        usePage<any>().props;
    const catalogueOn = {
        products: catalogue?.products ?? true,
        services: catalogue?.services ?? false,
        recipes: catalogue?.recipes ?? false,
    };
    const weighedSalesEnabled = weighedSales?.enabled ?? true;
    const scaleMode: 'weight' | 'price' =
        weighedSales?.scale?.mode === 'price' ? 'price' : 'weight';
    const userRole = auth.roles?.[0] || 'Operator';
    const initials = (auth.user?.name || 'U')
        .split(' ')
        .map((part: string) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    const [search, setSearch] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<number | 'all'>(
        'all',
    );
    const [kind, setKind] = useState<
        'all' | 'products' | 'services' | 'recipes'
    >('all');
    const kindTabs = useMemo(
        () => [
            { key: 'all' as const, label: 'All', icon: LayoutGrid },
            ...(catalogueOn.products
                ? [
                      {
                          key: 'products' as const,
                          label: 'Products',
                          icon: Package,
                      },
                  ]
                : []),
            ...(catalogueOn.services
                ? [{ key: 'services' as const, label: 'Services', icon: Wand2 }]
                : []),
            ...(catalogueOn.recipes
                ? [
                      {
                          key: 'recipes' as const,
                          label: 'Cafe',
                          icon: UtensilsCrossed,
                      },
                  ]
                : []),
        ],
        [catalogueOn.products, catalogueOn.services, catalogueOn.recipes],
    );
    const matchesKind = useCallback(
        (product: any) => {
            if (kind === 'all') return true;

            const isRecipe =
                Boolean(product?.has_bom) || product?.item_type === 'recipe';

            if (kind === 'services') return Boolean(product?.is_service);
            if (kind === 'recipes') return isRecipe;

            return !product?.is_service && !isRecipe;
        },
        [kind],
    );
    const {
        ids: favouriteIds,
        toggle: toggleFavourite,
        isFavourite,
    } = usePosFavourites();
    const searchInputRef = useRef<HTMLInputElement>(null);
    const productScrollRef = useRef<HTMLDivElement>(null);
    const [cart, setCart] = useState<any[]>([]);
    const [selectedCustomer, setSelectedCustomer] =
        useState<any>(defaultCustomer);
    const [delivery, setDelivery] = useState<DeliveryDraft>({
        enabled: false,
        address: '',
        contactName: '',
        contactPhone: '',
        scheduledFor: '',
    });
    const [mobilePane, setMobilePane] = useState<'products' | 'cart'>(
        'products',
    );

    const [isPaymentOpen, setPaymentOpen] = useState(false);
    const [payableAmount, setPayableAmount] = useState(0);
    const [paymentPreset, setPaymentPreset] = useState<PaymentPreset | null>(
        null,
    );
    const [showClearModal, setShowClearModal] = useState(false);
    const [showReceiptModal, setShowReceiptModal] = useState(false);
    const [showCloseModal, setShowCloseModal] = useState(false);

    const [showResumeConfirm, setShowResumeConfirm] = useState(false);
    const [saleToResume, setSaleToResume] = useState<any>(null);
    const [isResuming, setIsResuming] = useState(false);

    const [lastSaleData, setLastSaleData] = useState<any>(null);
    const receiptRef = useRef<HTMLDivElement>(null);

    const [weightRequest, setWeightRequest] = useState<{
        product: any;
        mode: 'add' | 'edit';
    } | null>(null);

    const cartTaxLines = useMemo(
        () =>
            tax.enabled
                ? cart.reduce(
                      (acc, item) => {
                          const line = computeTax(unitPriceWithExtras(item), {
                              class: item.tax_class,
                              defaultClass: tax.default_class,
                              inclusive: tax.prices_include_tax,
                              quantity: item.qty,
                              classes: taxClasses,
                          });
                          acc.gross =
                              Math.round((acc.gross + line.gross) * 100) / 100;
                          acc.tax =
                              Math.round((acc.tax + line.tax) * 100) / 100;
                          return acc;
                      },
                      { gross: 0, tax: 0 },
                  )
                : null,
        [cart, tax, taxClasses],
    );

    const cartTotal = useMemo(
        () =>
            cartTaxLines
                ? cartTaxLines.gross
                : cart.reduce(
                      (sum, item) => sum + unitPriceWithExtras(item) * item.qty,
                      0,
                  ),
        [cart, cartTaxLines],
    );

    const cartCount = useMemo(() => cart.length, [cart]);

    const favouriteProducts = useMemo(() => {
        const byId = new Map(initialProducts.map((p: any) => [p.id, p]));
        const merged = [
            ...favouriteIds.map((id) => byId.get(id)),
            ...favourites,
        ];
        const seen = new Set<number>();

        return merged
            .filter((p: any) => {
                if (!p || seen.has(p.id)) return false;
                seen.add(p.id);
                return true;
            })
            .slice(0, 8);
    }, [favouriteIds, favourites, initialProducts]);

    const handlePrint = useReactToPrint({
        contentRef: receiptRef,
        documentTitle: 'Receipt',
        onAfterPrint: () => {
            setShowReceiptModal(false);
            setCart([]);
        },
    });

    useEffect(() => {
        if (flash?.receipt_data) {
            toast.success('Sale completed successfully.');
            setPaymentOpen(false);
            setPaymentPreset(null);
            void triggerCashDrawer(flash.receipt_data.id);
            setLastSaleData({
                ...flash.receipt_data,
                items: cart.map((item) => {
                    const line = tax.enabled
                        ? computeTax(item.price, {
                              class: item.tax_class,
                              defaultClass: tax.default_class,
                              inclusive: tax.prices_include_tax,
                              quantity: item.qty,
                              classes: taxClasses,
                          })
                        : null;
                    return {
                        ...item,
                        line_total: line ? line.gross : item.price * item.qty,
                    };
                }),
                total_amount: flash.receipt_data.total ?? cartTotal,
                tax_enabled: tax.enabled,
                tax_amount: flash.receipt_data.tax ?? 0,
                tax_inclusive: tax.prices_include_tax,
                tendered_amount: payableAmount,
                customer_name: selectedCustomer?.name || 'Walk-In Customer',
            });
            setCart([]);
            setShowReceiptModal(true);
        } else if (flash?.success && !flash?.receipt_data) {
            toast.success(flash.success);
            if (flash.success.includes('Parked') && cart.length > 0) {
                setCart([]);
            }
        } else if (flash?.error) {
            toast.error(flash.error);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [flash]);

    const skipsStock = (product: any) =>
        Boolean(
            product?.sells_without_stock ||
                product?.is_service ||
                product?.item_type === 'service' ||
                product?.has_bom,
        );

    const addToCart = (product: any) => {
        const priceToUse =
            product.offer?.price || product.price || product.retail_price || 0;
        const inCart = cart.find((i) => i.id === product.id);
        const currentQty = inCart ? inCart.qty : 0;

        if (!skipsStock(product) && currentQty + 1 > product.stock) {
            toast.error(`Only ${product.stock} left in stock.`);
            return;
        }

        setCart((prev) => {
            const existing = prev.find((item) => item.id === product.id);
            if (existing) {
                return prev.map((item) =>
                    item.id === product.id
                        ? { ...item, qty: item.qty + 1 }
                        : item,
                );
            }
            return [
                ...prev,
                {
                    ...product,
                    price: priceToUse,
                    qty: 1,
                    priceType: 'retail',
                    addons: [],
                },
            ];
        });
    };

    const updateQty = (id: number, delta: number) => {
        setCart((prev) =>
            prev
                .map((item) => {
                    if (item.id === id) {
                        return {
                            ...item,
                            qty: Math.max(0, item.qty + delta),
                        };
                    }
                    return item;
                })
                .filter((item) => item.qty > 0),
        );
    };

    const unitOf = (product: any) =>
        String(product.unit_name || 'unit').toLowerCase();

    const addWeighedToCart = (
        product: any,
        quantity: number,
        announce = false,
    ) => {
        const unit = unitOf(product);
        const inCart = cart.find((item) => item.id === product.id);
        const currentQty = inCart ? inCart.qty : 0;

        if (
            !skipsStock(product) &&
            currentQty + quantity > Number(product.stock) + 0.0005
        ) {
            toast.error(
                `Only ${formatQuantity(product.stock)} ${unit} of ${product.name} left in stock.`,
            );
            return false;
        }

        setCart((prev) => {
            const existing = prev.find((item) => item.id === product.id);

            if (existing) {
                return prev.map((item) =>
                    item.id === product.id
                        ? {
                              ...item,
                              qty: Number((item.qty + quantity).toFixed(3)),
                          }
                        : item,
                );
            }

            return [
                ...prev,
                {
                    ...product,
                    price: product.offer?.price || product.retail_price || 0,
                    qty: quantity,
                    priceType: 'retail',
                    addons: [],
                },
            ];
        });

        if (announce) {
            toast.success(
                `${formatQuantity(quantity)} ${unit} of ${product.name} added.`,
            );
        }

        return true;
    };

    /**
     * Price-mode scale labels carry the printed total, not a weight. The line
     * back-solves its quantity from the unit price so the line total equals
     * the amount on the label (including the scale's minimum charge).
     */
    const addPriceLabelToCart = (product: any, total: number) => {
        const unit = unitOf(product);
        const unitPrice = Number(
            product.offer?.price || product.retail_price || 0,
        );

        if (unitPrice <= 0) {
            toast.error(
                `${product.name} has no retail price, so the label total can't be matched.`,
            );
            return false;
        }

        const quantity = Math.max(
            0.001,
            Number((total / unitPrice).toFixed(3)),
        );
        const inCart = cart.find((item) => item.id === product.id);
        const currentQty = inCart ? inCart.qty : 0;

        if (
            !skipsStock(product) &&
            currentQty + quantity > Number(product.stock) + 0.0005
        ) {
            toast.error(
                `Only ${formatQuantity(product.stock)} ${unit} of ${product.name} left in stock.`,
            );
            return false;
        }

        setCart((prev) => {
            const existing = prev.find((item) => item.id === product.id);

            if (existing) {
                const newQty = Number((existing.qty + quantity).toFixed(3));
                const newPrice = Number(
                    ((existing.qty * existing.price + total) / newQty).toFixed(
                        2,
                    ),
                );

                return prev.map((item) =>
                    item.id === product.id
                        ? {
                              ...item,
                              qty: newQty,
                              price: newPrice,
                              priceType: 'manual',
                          }
                        : item,
                );
            }

            return [
                ...prev,
                {
                    ...product,
                    qty: quantity,
                    price: Number((total / quantity).toFixed(2)),
                    priceType: 'manual',
                    addons: [],
                },
            ];
        });

        toast.success(
            `Scale label for ${product.name}: KES ${formatMoney(total)} (${formatQuantity(quantity)} ${unit}).`,
        );

        return true;
    };

    const handleAddProduct = (product: any) => {
        if (weighedSalesEnabled && product.unit_sold_by === 'measure') {
            setWeightRequest({ product, mode: 'add' });
            return;
        }

        addToCart(product);
    };

    const handleEditWeight = (item: any) => {
        if (!weighedSalesEnabled || item.unit_sold_by !== 'measure') return;
        setWeightRequest({ product: item, mode: 'edit' });
    };

    const applyWeight = (quantity: number) => {
        if (!weightRequest) return;

        const { product, mode } = weightRequest;

        if (mode === 'edit') {
            if (
                !skipsStock(product) &&
                quantity > Number(product.stock) + 0.0005
            ) {
                toast.error(
                    `Only ${formatQuantity(product.stock)} ${unitOf(product)} of ${product.name} left in stock.`,
                );
                return;
            }

            setCart((prev) =>
                prev.map((item) =>
                    item.id === product.id ? { ...item, qty: quantity } : item,
                ),
            );
            setWeightRequest(null);
            return;
        }

        if (addWeighedToCart(product, quantity, true)) {
            setWeightRequest(null);
        }
    };

    const updateItemPrice = (id: number, newPrice: number, type: string) => {
        setCart((prev) =>
            prev.map((item) =>
                item.id === id
                    ? { ...item, price: newPrice, priceType: type }
                    : item,
            ),
        );
    };

    const updateSerials = (id: number, serials: string[]) => {
        setCart((prev) =>
            prev.map((item) => (item.id === id ? { ...item, serials } : item)),
        );
    };

    const toggleAddon = (id: number, addon: any) => {
        setCart((prev) =>
            prev.map((item) => {
                if (item.id !== id) return item;

                const selected: any[] = Array.isArray(item.addons)
                    ? item.addons
                    : [];
                const exists = selected.some(
                    (row: any) => Number(row.id) === Number(addon.id),
                );

                return {
                    ...item,
                    addons: exists
                        ? selected.filter(
                              (row: any) => Number(row.id) !== Number(addon.id),
                          )
                        : [
                              ...selected,
                              {
                                  id: addon.id,
                                  name: addon.name,
                                  price: Number(addon.price || 0),
                                  quantity: Number(addon.quantity || 0),
                                  unit: addon.unit,
                              },
                          ],
                };
            }),
        );
    };

    const hasMissingSerials = () =>
        cart.some((item: any) => {
            if (!item.tracks_serial) return false;
            const needed = Math.max(1, Math.ceil(Number(item.qty) || 1));
            const serials = Array.isArray(item.serials) ? item.serials : [];
            const filled = serials
                .slice(0, needed)
                .map((value: any) => String(value ?? '').trim())
                .filter((value: string) => value.length > 0);
            const unique = new Set(
                filled.map((value: string) => value.toLowerCase()),
            );
            return filled.length < needed || unique.size !== filled.length;
        });

    const handleCheckout = (preset?: PaymentPreset) => {
        if (cart.length === 0) return toast.error('Cart is empty.');
        if (hasMissingSerials()) {
            return toast.error(
                'Enter a unique serial number for every tracked unit before checkout.',
            );
        }
        setPayableAmount(cartTotal);
        setPaymentPreset(preset ?? null);
        setPaymentOpen(true);
    };

    const closePayment = () => {
        setPaymentOpen(false);
        setPaymentPreset(null);
    };

    const handleClearCart = () => {
        if (cart.length === 0) return;
        setShowClearModal(true);
    };

    const confirmClearCart = () => {
        setCart([]);
        setShowClearModal(false);
        toast.info('Cart cleared.');
    };

    const handleParkSale = () => {
        if (cart.length === 0) return toast.error('Cart is empty.');

        router.post(
            route('pos.store'),
            {
                customer_id: selectedCustomer?.id,
                cart: cart.map((i) => ({
                    id: i.id,
                    qty: i.qty,
                    price: i.price,
                    priceType: i.priceType,
                    addons: (i.addons || []).map((addon: any) => addon.id),
                })),
                status: 'parked',
                payments: [],
            },
            {
                preserveState: true,
                preserveScroll: true,
                onError: () => toast.error('Could not hold this bill.'),
            },
        );
    };

    const handleRequestResume = (sale: any) => {
        if (cart.length > 0) {
            setSaleToResume(sale);
            setShowResumeConfirm(true);
        } else {
            executeResume(sale);
        }
    };

    const executeResume = (sale: any) => {
        if (!sale) return;
        setIsResuming(true);
        const itemsToRestore =
            sale.items?.map((item: any) => {
                const addons = Array.isArray(item.addons) ? item.addons : [];
                const addonSum = addons.reduce(
                    (sum: number, addon: any) =>
                        sum + Number(addon?.price || 0),
                    0,
                );
                const addonOptions = (item.product?.components ?? [])
                    .filter((line: any) => line.is_addon && line.component)
                    .map((line: any) => ({
                        id: line.component_product_id,
                        name: line.component.name,
                        price: Number(line.addon_price || 0),
                        quantity: Number(line.quantity || 0),
                        unit: line.component.unit?.name ?? null,
                    }));

                return {
                    id: item.product_id,
                    name: item.product?.name || 'Unknown item',
                    qty: item.quantity,
                    price: Math.max(0, Number(item.unit_price) - addonSum),
                    stock: item.product?.stocks?.[0]?.current_stock || 999,
                    tax_class:
                        item.tax_class ?? item.product?.tax_class ?? null,
                    unit_name: item.product?.unit?.name ?? null,
                    unit_sold_by: item.product?.unit?.sold_by ?? 'count',
                    retail_price: Math.max(
                        0,
                        Number(item.unit_price) - addonSum,
                    ),
                    wholesale_price: null,
                    special_price: null,
                    priceType: 'manual',
                    addons,
                    addon_options: addonOptions,
                };
            }) || [];

        const customerToRestore = sale.customer || defaultCustomer;

        router.delete(route('pos.destroy', sale.id), {
            preserveState: true,
            preserveScroll: true,
            onSuccess: () => {
                setCart(itemsToRestore);
                setSelectedCustomer(customerToRestore);
                setMobilePane('cart');
                toast.info(`Resumed bill ${sale.receipt_number}.`);
                setShowResumeConfirm(false);
                setSaleToResume(null);
                setIsResuming(false);
            },
            onError: () => {
                toast.error('Could not resume this bill.');
                setIsResuming(false);
            },
        });
    };

    const filteredProducts = useMemo(() => {
        return initialProducts.filter((p) => {
            const matchesSearch =
                p.name.toLowerCase().includes(search.toLowerCase()) ||
                p.sku.toLowerCase().includes(search.toLowerCase()) ||
                String(p.barcode ?? '').includes(search.trim()) ||
                String(p.plu ?? '').includes(search.trim());
            const matchesCategory =
                selectedCategory === 'all' ||
                p.category_id === selectedCategory;
            return matchesSearch && matchesCategory && matchesKind(p);
        });
    }, [search, selectedCategory, initialProducts, matchesKind]);

    const measuredByPlu = (plu: string) =>
        initialProducts.find(
            (product) =>
                product.unit_sold_by === 'measure' &&
                String(product.plu ?? '').padStart(5, '0') === plu,
        );

    const handleScanEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== 'Enter') return;

        const raw = search.trim();
        if (!raw) return;

        event.preventDefault();

        if (weighedSalesEnabled) {
            const weighed = decodeWeighCode(raw, scaleMode);

            if (weighed) {
                const product = measuredByPlu(weighed.plu);

                if (!product) {
                    toast.error(`No product uses scale code ${weighed.plu}.`);
                } else if (scaleMode === 'price') {
                    addPriceLabelToCart(product, weighed.value);
                } else {
                    addWeighedToCart(
                        product,
                        weighed.quantity ?? weighed.value,
                        true,
                    );
                }

                setSearch('');
                return;
            }

            if (/^\d{4,5}$/.test(raw)) {
                const product = measuredByPlu(raw.padStart(5, '0'));

                if (product) {
                    setWeightRequest({ product, mode: 'add' });
                    setSearch('');
                    return;
                }
            }
        }

        const exact = initialProducts.find(
            (product) =>
                (product.barcode && product.barcode === raw) ||
                String(product.sku ?? '').toLowerCase() === raw.toLowerCase(),
        );

        if (exact) {
            handleAddProduct(exact);
            setSearch('');
            return;
        }

        if (filteredProducts.length === 1) {
            handleAddProduct(filteredProducts[0]);
            setSearch('');
            return;
        }

        if (filteredProducts.length === 0) {
            toast.error(`No product matches “${raw}”.`);
        }
    };

    return (
        <div className="flex h-dvh w-full flex-col overflow-hidden bg-background font-sans text-foreground">
            <Head title="POS Terminal" />
            <OpenRegisterModal show={!activeSession} />

            {/* HEADER */}
            <header className="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-3 sm:h-16 sm:gap-4 sm:px-5">
                <div className="flex shrink-0 items-center gap-1.5 text-[12px]">
                    <Link
                        href={route('dashboard')}
                        className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
                        aria-label="Back to dashboard"
                    >
                        <Home size={16} />
                        <span className="hidden sm:inline">Dashboard</span>
                    </Link>
                    <ChevronRight
                        size={13}
                        className="hidden text-muted-foreground/60 sm:block"
                    />
                    <span className="hidden items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1 text-[10px] font-semibold tracking-wide text-primary uppercase sm:flex">
                        <Store size={11} />
                        POS terminal
                    </span>
                </div>

                <div className="relative mx-auto w-full max-w-xl flex-1">
                    <Search
                        size={16}
                        className="absolute top-3 left-3 text-muted-foreground"
                    />
                    <Input
                        ref={searchInputRef}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={handleScanEnter}
                        placeholder="Scan barcode, scale label or search…"
                        className="h-10 rounded-lg border-border bg-secondary/40 pl-9 text-[13px] focus-visible:ring-primary/30"
                        autoFocus
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch('')}
                            className="absolute top-3 right-3 text-muted-foreground transition-colors hover:text-foreground"
                            aria-label="Clear search"
                        >
                            <X size={15} />
                        </button>
                    )}
                </div>

                <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                    {activeSession ? (
                        <button
                            type="button"
                            onClick={() => setShowCloseModal(true)}
                            className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2 py-1.5 transition-colors hover:bg-secondary"
                            title="Close this shift"
                        >
                            <Wifi size={13} className="text-primary" />
                            <span className="hidden text-[11px] font-semibold sm:inline">
                                Shift #{activeSession.id}
                            </span>
                            <span className="text-[10px] font-semibold text-primary uppercase sm:hidden">
                                Open
                            </span>
                        </button>
                    ) : (
                        <span className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase">
                            <WifiOff size={13} />
                            Closed
                        </span>
                    )}

                    <div className="flex items-center gap-2 border-l border-border pl-2 sm:pl-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                            {initials}
                        </span>
                        <span className="hidden flex-col md:flex">
                            <span className="text-[12px] leading-none font-semibold">
                                {auth.user?.name}
                            </span>
                            <span className="mt-1 text-[10px] text-muted-foreground capitalize">
                                {String(userRole).replace(/-/g, ' ')}
                            </span>
                        </span>
                    </div>
                </div>
            </header>

            {/* MAIN */}
            <div
                className={cn(
                    'flex min-h-0 flex-1 overflow-hidden',
                    !activeSession && 'pointer-events-none blur-sm',
                )}
            >
                <div
                    className={cn(
                        'min-w-0 flex-1 flex-col',
                        mobilePane === 'products' ? 'flex' : 'hidden lg:flex',
                    )}
                >
                    <div className="shrink-0 border-b border-border bg-card">
                        {kindTabs.length > 2 && (
                            <div className="flex items-center gap-1 overflow-x-auto px-3 pt-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                {kindTabs.map((tab) => {
                                    const Icon = tab.icon;
                                    return (
                                        <button
                                            key={tab.key}
                                            type="button"
                                            onClick={() => {
                                                setKind(tab.key);
                                                setSelectedCategory('all');
                                            }}
                                            className={cn(
                                                'flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors',
                                                kind === tab.key
                                                    ? 'bg-primary/10 text-primary'
                                                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                                            )}
                                        >
                                            <Icon size={12} />
                                            {tab.label}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                        <CategoryTabs
                            categories={categories}
                            selected={selectedCategory}
                            onSelect={setSelectedCategory}
                        />
                    </div>
                    <div
                        ref={productScrollRef}
                        className="flex-1 overflow-y-auto p-3 pb-28 sm:p-4 sm:pb-28 lg:pb-4"
                    >
                        {search === '' && selectedCategory === 'all' && (
                            <PosFavourites
                                products={favouriteProducts.filter(matchesKind)}
                                isFavourite={isFavourite}
                                onAdd={handleAddProduct}
                                onToggleFavourite={toggleFavourite}
                            />
                        )}
                        <ProductGrid
                            products={filteredProducts}
                            onAdd={handleAddProduct}
                            isFavourite={isFavourite}
                            onToggleFavourite={toggleFavourite}
                        />
                    </div>
                </div>

                <div
                    className={cn(
                        'z-20 h-full min-h-0 shrink-0 flex-col border-l border-border bg-card lg:flex lg:w-[400px] xl:w-[430px]',
                        mobilePane === 'cart' ? 'flex w-full' : 'hidden',
                    )}
                >
                    <button
                        type="button"
                        onClick={() => setMobilePane('products')}
                        className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border px-3 text-[12px] font-semibold text-muted-foreground transition-colors hover:text-foreground lg:hidden"
                    >
                        <ChevronLeft size={14} />
                        Add more items
                    </button>
                    <div className="min-h-0 flex-1">
                        <ActiveCart
                            cart={cart}
                            customers={customers}
                            selectedCustomer={selectedCustomer}
                            defaultCustomer={defaultCustomer}
                            setCustomer={setSelectedCustomer}
                            updateQty={updateQty}
                            updateSerials={updateSerials}
                            updatePrice={updateItemPrice}
                            onToggleAddon={toggleAddon}
                            onEditWeight={handleEditWeight}
                            total={cartTotal}
                            delivery={delivery}
                            onDeliveryChange={setDelivery}
                            onCheckout={handleCheckout}
                            onPark={handleParkSale}
                            onClear={handleClearCart}
                            parkedSales={parkedSales}
                            onResume={handleRequestResume}
                            tax={tax}
                            taxClasses={taxClasses}
                            onFocusSearch={() =>
                                searchInputRef.current?.focus()
                            }
                            onShowFavourites={() => {
                                setMobilePane('products');
                                setSearch('');
                                setSelectedCategory('all');
                                productScrollRef.current?.scrollTo({
                                    top: 0,
                                    behavior: 'smooth',
                                });
                            }}
                        />
                    </div>
                </div>
            </div>

            {/* MOBILE STICKY CART BAR */}
            {mobilePane === 'products' && (
                <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+10px)] shadow-[0_-6px_20px_rgba(0,0,0,0.08)] backdrop-blur lg:hidden">
                    <div className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                            <p className="text-[10.5px] font-medium text-muted-foreground">
                                {cartCount > 0
                                    ? `${cartCount} item${cartCount === 1 ? '' : 's'} in cart`
                                    : 'No items yet'}
                            </p>
                            <p className="text-[16px] leading-tight font-semibold tabular">
                                <span className="mr-0.5 text-[10px] font-medium text-muted-foreground">
                                    KSh
                                </span>
                                {formatMoney(cartTotal)}
                            </p>
                        </div>
                        {cart.length === 0 ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setMobilePane('cart')}
                                className="h-10 rounded-lg border-border px-3.5 text-[12px] font-semibold"
                            >
                                <ShoppingBasket size={14} />
                                Cart
                                {parkedSales.length > 0 &&
                                    ` · ${parkedSales.length} held`}
                            </Button>
                        ) : (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleParkSale}
                                    className="h-10 rounded-lg border-border px-3 text-[12px] font-semibold"
                                >
                                    <PauseCircle size={14} />
                                    Hold
                                </Button>
                                <Button
                                    type="button"
                                    onClick={() => setMobilePane('cart')}
                                    className="h-10 rounded-lg px-3.5 text-[12px] font-semibold"
                                >
                                    <ShoppingBasket size={14} />
                                    Review & pay
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* MODALS */}
            <SuccessSheet
                open={showReceiptModal}
                sale={lastSaleData}
                onClose={() => {
                    setShowReceiptModal(false);
                    setCart([]);
                }}
                onPrint={handlePrint}
            />
            <div className="hidden">
                <ReceiptTemplate
                    ref={receiptRef}
                    data={lastSaleData}
                    items={lastSaleData?.items || []}
                    company={company}
                    brandingName={branding?.product_name}
                />
            </div>

            <ClearCartModal
                open={showClearModal}
                onClose={() => setShowClearModal(false)}
                onConfirm={confirmClearCart}
                itemCount={cartCount}
            />

            <PosPaymentModal
                isOpen={isPaymentOpen}
                onClose={closePayment}
                totalAmount={payableAmount}
                initialMethod={paymentPreset?.method}
                initialTendered={paymentPreset?.tendered}
                delivery={delivery}
                onSaleCompleted={() =>
                    setDelivery({
                        enabled: false,
                        address: '',
                        contactName: '',
                        contactPhone: '',
                        scheduledFor: '',
                    })
                }
                customer={
                    selectedCustomer || { id: 1, name: 'Walk-in Customer' }
                }
                cartData={cart.map((i: any) => ({
                    id: i.id,
                    qty: i.qty,
                    price: i.price,
                    priceType: i.priceType,
                    addons: (i.addons || []).map((addon: any) => addon.id),
                    serials: Array.isArray(i.serials)
                        ? i.serials
                              .slice(
                                  0,
                                  Math.max(1, Math.ceil(Number(i.qty) || 1)),
                              )
                              .map((value: any) => String(value ?? '').trim())
                              .filter(Boolean)
                        : [],
                }))}
            />

            <CloseRegisterModal
                isOpen={showCloseModal}
                onClose={() => setShowCloseModal(false)}
                sessionStart={
                    activeSession?.start_time
                        ? new Date(activeSession.start_time).toLocaleTimeString(
                              [],
                              { hour: '2-digit', minute: '2-digit' },
                          )
                        : 'Unknown'
                }
            />

            <WeightDialog
                open={!!weightRequest}
                product={weightRequest?.product ?? null}
                mode={weightRequest?.mode ?? 'add'}
                initialQty={
                    weightRequest?.mode === 'edit'
                        ? Number(weightRequest.product.qty ?? 1)
                        : 1
                }
                available={
                    weightRequest
                        ? skipsStock(weightRequest.product)
                            ? undefined
                            : Math.max(
                                  0,
                                  Number(weightRequest.product.stock) -
                                      (weightRequest.mode === 'add'
                                          ? (cart.find(
                                                (item) =>
                                                    item.id ===
                                                    weightRequest.product.id,
                                            )?.qty ?? 0)
                                          : 0),
                              )
                        : undefined
                }
                onClose={() => setWeightRequest(null)}
                onConfirm={applyWeight}
            />

            <ConfirmDialog
                open={showResumeConfirm}
                onOpenChange={(open) => {
                    setShowResumeConfirm(open);
                    if (!open) setSaleToResume(null);
                }}
                title="Replace the current sale?"
                confirmLabel="Resume bill"
                cancelLabel="Keep current sale"
                tone="destructive"
                processing={isResuming}
                description={
                    <span className="block space-y-2">
                        <span className="block">
                            Resuming{' '}
                            <span className="font-semibold text-foreground">
                                {saleToResume?.receipt_number}
                            </span>{' '}
                            will clear the {cart.length} item
                            {cart.length === 1 ? '' : 's'} currently on the
                            ticket.
                        </span>
                        <span className="block">
                            The held bill will take its place and be removed
                            from the held list.
                        </span>
                    </span>
                }
                onConfirm={() => executeResume(saleToResume)}
            />
        </div>
    );
}
