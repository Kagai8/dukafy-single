import { SmartImage } from '@/components/ui/smart-image';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Heart, Plus } from 'lucide-react';

interface Product {
    id: number;
    name: string;
    retail_price: number;
    stock: number;
    main_image: string | null;
    unit_name?: string | null;
    unit_sold_by?: string | null;
    item_type?: 'goods' | 'service';
    is_service?: boolean;
    has_bom?: boolean;
    sells_without_stock?: boolean;
    offer?: {
        value_label: string;
        price: number;
    } | null;
}

export default function PosFavourites({
    products,
    isFavourite,
    onAdd,
    onToggleFavourite,
}: {
    products: Product[];
    isFavourite: (id: number) => boolean;
    onAdd: (p: Product) => void;
    onToggleFavourite: (id: number) => void;
}) {
    if (products.length === 0) return null;

    return (
        <section aria-label="Favourites" className="mb-3">
            <div className="mb-2 flex items-baseline justify-between px-0.5">
                <h2 className="text-[13px] font-semibold">Favourites</h2>
                <span className="text-[10.5px] font-medium text-muted-foreground">
                    Tap to quick add
                </span>
            </div>

            <div className="-mx-0.5 flex gap-2 overflow-x-auto px-0.5 pb-1">
                {products.map((product) => {
                    const unlimited = Boolean(
                        product.sells_without_stock ||
                            product.is_service ||
                            product.item_type === 'service' ||
                            product.has_bom,
                    );
                    const outOfStock = !unlimited && product.stock <= 0;
                    const favourite = isFavourite(product.id);

                    return (
                        <div
                            key={product.id}
                            className="relative w-[188px] shrink-0"
                        >
                            <button
                                type="button"
                                disabled={outOfStock}
                                onClick={() => onAdd(product)}
                                className={cn(
                                    'flex w-full items-center gap-2 rounded-xl border border-border bg-card p-1.5 pr-7 text-left transition-all',
                                    outOfStock
                                        ? 'cursor-not-allowed opacity-60'
                                        : 'hover:border-primary/40 hover:shadow-sm active:scale-[0.98]',
                                )}
                            >
                                <SmartImage
                                    src={product.main_image}
                                    alt={product.name}
                                    fallback={product.name}
                                    fit="contain"
                                    className="h-10 w-10 shrink-0 rounded-lg bg-secondary/30"
                                    imgClassName="p-1"
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="line-clamp-1 text-[11.5px] font-semibold">
                                        {product.name}
                                    </span>
                                    <span className="mt-0.5 block text-[11.5px] font-semibold text-primary tabular">
                                        KSh{' '}
                                        {formatMoney(
                                            product.offer?.price ??
                                                product.retail_price,
                                        )}
                                        {product.unit_sold_by === 'measure'
                                            ? ` / ${String(product.unit_name ?? 'unit').toLowerCase()}`
                                            : ''}
                                    </span>
                                    {product.offer && (
                                        <span className="text-[9px] font-semibold tracking-wide text-primary/80 uppercase">
                                            {product.offer.value_label}
                                        </span>
                                    )}
                                </span>
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground">
                                    <Plus size={11} />
                                </span>
                            </button>

                            <button
                                type="button"
                                aria-label={
                                    favourite
                                        ? `Remove ${product.name} from favourites`
                                        : `Add ${product.name} to favourites`
                                }
                                aria-pressed={favourite}
                                onClick={() => onToggleFavourite(product.id)}
                                className={cn(
                                    'absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full transition-colors',
                                    favourite
                                        ? 'text-destructive'
                                        : 'text-muted-foreground/60 hover:text-destructive',
                                )}
                            >
                                <Heart
                                    size={11}
                                    className={favourite ? 'fill-current' : ''}
                                />
                            </button>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
