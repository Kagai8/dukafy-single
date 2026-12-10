import { SmartImage } from '@/components/ui/smart-image';
import { formatMoney, formatQuantity } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Heart, PackageX, Plus } from 'lucide-react';

interface Product {
    id: number;
    name: string;
    sku: string;
    retail_price: number;
    stock: number;
    main_image: string | null;
    category_name: string | null;
    unit_name?: string | null;
    unit_sold_by?: string | null;
    item_type?: 'goods' | 'service';
    is_service?: boolean;
    has_bom?: boolean;
    sells_without_stock?: boolean;
    offer?: {
        id: number;
        label: string;
        value_label: string;
        price: number;
    } | null;
}

export default function ProductGrid({
    products,
    onAdd,
    isFavourite,
    onToggleFavourite,
}: {
    products: Product[];
    onAdd: (p: Product) => void;
    isFavourite: (id: number) => boolean;
    onToggleFavourite: (id: number) => void;
}) {
    if (products.length === 0) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-secondary/60 text-muted-foreground">
                    <PackageX size={24} />
                </span>
                <p className="text-[13px] font-semibold">No products found</p>
                <p className="max-w-[220px] text-[12px] text-muted-foreground">
                    Adjust the search or pick another category.
                </p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {products.map((product, index) => {
                const unlimited = Boolean(
                    product.sells_without_stock ||
                        product.is_service ||
                        product.item_type === 'service' ||
                        product.has_bom,
                );
                const outOfStock = !unlimited && product.stock <= 0;
                const favourite = isFavourite(product.id);
                const weighed = product.unit_sold_by === 'measure';
                const unit = String(product.unit_name ?? 'unit').toLowerCase();

                return (
                    <div
                        key={product.id}
                        role="button"
                        tabIndex={0}
                        aria-disabled={outOfStock}
                        onClick={() => !outOfStock && onAdd(product)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                if (!outOfStock) onAdd(product);
                            }
                        }}
                        className={cn(
                            'group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-all',
                            outOfStock
                                ? 'cursor-not-allowed opacity-70'
                                : 'hover:border-primary/40 hover:shadow-sm active:scale-[0.98]',
                        )}
                    >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-secondary/30">
                            <SmartImage
                                src={product.main_image}
                                alt={product.name}
                                fallback={product.name}
                                fit="contain"
                                className="h-full w-full"
                                eager={index < 8}
                                imgClassName={cn(
                                    'p-3',
                                    outOfStock && 'grayscale',
                                )}
                            />

                            <button
                                type="button"
                                aria-label={
                                    favourite
                                        ? `Remove ${product.name} from favourites`
                                        : `Add ${product.name} to favourites`
                                }
                                aria-pressed={favourite}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleFavourite(product.id);
                                }}
                                className={cn(
                                    'absolute top-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-border/70 bg-card/90 shadow-sm backdrop-blur-sm transition-colors',
                                    favourite
                                        ? 'text-destructive'
                                        : 'text-muted-foreground/70 hover:text-destructive',
                                )}
                            >
                                <Heart
                                    size={12}
                                    className={favourite ? 'fill-current' : ''}
                                />
                            </button>

                            <span className="absolute top-2 right-1.5 flex items-center gap-1 rounded-full border border-border/70 bg-card/90 px-1.5 py-0.5 text-[9px] font-semibold text-foreground/80 shadow-sm backdrop-blur-sm">
                                <span
                                    className={cn(
                                        'h-1.5 w-1.5 rounded-full',
                                        outOfStock
                                            ? 'bg-muted-foreground/50'
                                            : unlimited
                                              ? 'bg-success'
                                              : product.stock <= 5
                                                ? 'bg-warning'
                                                : 'bg-success',
                                    )}
                                />
                                {outOfStock
                                    ? 'Sold out'
                                    : unlimited
                                      ? product.is_service ||
                                        product.item_type === 'service'
                                          ? 'Service'
                                          : 'Made to order'
                                      : weighed
                                        ? `${formatQuantity(product.stock)} ${unit} left`
                                        : `${product.stock} left`}
                            </span>

                            {product.offer && (
                                <span className="absolute bottom-1.5 left-1.5 rounded bg-primary px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-primary-foreground uppercase shadow-sm">
                                    {product.offer.value_label}
                                </span>
                            )}
                        </div>

                        <div className="flex flex-1 flex-col gap-0.5 p-2.5">
                            <span className="line-clamp-2 text-[12px] leading-snug font-semibold group-hover:text-primary">
                                {product.name}
                            </span>
                            <span className="line-clamp-1 text-[10.5px] text-muted-foreground">
                                {product.category_name ?? product.sku}
                            </span>
                            <div className="mt-auto flex items-end justify-between gap-1 pt-1">
                                <span className="text-[13px] font-semibold tabular">
                                    <span className="mr-0.5 text-[9px] font-medium text-muted-foreground">
                                        KSh
                                    </span>
                                    {formatMoney(
                                        product.offer?.price ??
                                            product.retail_price,
                                    )}
                                    {weighed ? (
                                        <span className="text-[9px] font-medium text-muted-foreground">
                                            /{unit}
                                        </span>
                                    ) : null}
                                </span>
                                <button
                                    type="button"
                                    tabIndex={-1}
                                    aria-label={`Add ${product.name}`}
                                    disabled={outOfStock}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onAdd(product);
                                    }}
                                    className={cn(
                                        'flex h-6 w-6 items-center justify-center rounded-md transition-colors',
                                        outOfStock
                                            ? 'bg-secondary text-muted-foreground'
                                            : 'bg-secondary text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground',
                                    )}
                                >
                                    <Plus size={12} />
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
