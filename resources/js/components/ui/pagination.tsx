// resources/js/components/ui/pagination.tsx
import { Link } from '@inertiajs/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './select';

interface LinkProps {
    active: boolean;
    label: string;
    url: string | null;
}

interface PaginationData {
    links: LinkProps[];
    from: number;
    to: number;
    total: number;
}

interface PaginationProps {
    products: PaginationData;
    perPage: string;
    onPerPageChange: (value: string) => void;
    totalCount: number;
    filteredCount: number;
    search: string;
    embedded?: boolean;
}

const renderLabel = (label: string) => {
    if (label.includes('Previous')) return <ChevronLeft size={16} />;
    if (label.includes('Next')) return <ChevronRight size={16} />;
    if (label.includes('...')) return '…';
    return label;
};

export const Pagination = ({
    products,
    perPage,
    onPerPageChange,
    totalCount,
    filteredCount,
    search,
    embedded = false,
}: PaginationProps) => {
    const pageNumbers = products.links.filter((link) =>
        /^\d+$/.test(link.label),
    );
    const firstNumber = pageNumbers[0]?.label;
    const lastNumber = pageNumbers[pageNumbers.length - 1]?.label;

    return (
        <div
            className={
                embedded
                    ? 'flex flex-col gap-3 px-4 py-3 text-[12px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between'
                    : 'card-surface flex flex-col gap-3 px-4 py-3 text-[12px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between'
            }
        >
            <p>
                {search ? (
                    <>
                        Showing{' '}
                        <span className="font-semibold text-foreground tabular">
                            {filteredCount}
                        </span>{' '}
                        filtered result{filteredCount !== 1 ? 's' : ''} of{' '}
                        <span className="font-semibold text-foreground tabular">
                            {totalCount}
                        </span>
                    </>
                ) : (
                    <>
                        Showing{' '}
                        <span className="font-semibold text-foreground tabular">
                            {products.from}–{products.to}
                        </span>{' '}
                        of{' '}
                        <span className="font-semibold text-foreground tabular">
                            {products.total}
                        </span>{' '}
                        record{products.total !== 1 ? 's' : ''}
                    </>
                )}
            </p>

            <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                    <span className="hidden sm:inline">Rows per page</span>
                    <Select
                        onValueChange={onPerPageChange}
                        value={perPage}
                    >
                        <SelectTrigger className="h-8 w-[76px] rounded-[8px] text-xs">
                            <SelectValue placeholder="Rows" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="5">5</SelectItem>
                            <SelectItem value="10">10</SelectItem>
                            <SelectItem value="25">25</SelectItem>
                            <SelectItem value="50">50</SelectItem>
                            <SelectItem value="100">100</SelectItem>
                            <SelectItem value="-1">All</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                    {products.links.map((link, index) => {
                        const isNumber = /^\d+$/.test(link.label);
                        const hideOnMobile =
                            isNumber &&
                            !link.active &&
                            link.label !== firstNumber &&
                            link.label !== lastNumber;

                        return (
                            <Link
                                className={`inline-flex h-7 min-w-7 items-center justify-center rounded-[8px] border px-2 text-[12px] font-medium transition-colors ${
                                    link.active
                                        ? 'border-primary bg-primary font-semibold text-primary-foreground'
                                        : 'border-border text-foreground hover:border-primary/40 hover:bg-secondary'
                                } ${hideOnMobile ? 'hidden sm:inline-flex' : ''} ${!link.url ? 'pointer-events-none opacity-40' : ''}`}
                                href={link.url || '#'}
                                key={index}
                                aria-label={
                                    link.active
                                        ? `Page ${link.label}, current`
                                        : undefined
                                }
                                aria-current={link.active ? 'page' : undefined}
                            >
                                {renderLabel(link.label)}
                            </Link>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default Pagination;
