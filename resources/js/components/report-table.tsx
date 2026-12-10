/* eslint-disable @typescript-eslint/no-explicit-any */
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    Check,
    Clock,
    Columns3,
    FileSpreadsheet,
    FileText,
    RotateCw,
    Search,
    X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

interface TableColumn {
    label: string;
    key: string;
    className?: string;
    type?:
        | 'multi-values'
        | 'tag-array'
        | 'currency'
        | 'tag-status'
        | 'date-time'
        | 'number'
        | 'badge';
    defaultHidden?: boolean;
    sortable?: boolean;
    isTotalable?: boolean;
    isAction?: boolean;
}

interface TableAction {
    label: string;
    icon: any;
    className?: string;
    permission?: string;
    condition?: (row: any) => boolean;
}

interface ReportTableProps {
    moduleName: string;
    columns: TableColumn[];
    actions?: TableAction[];
    data: any[];
    from?: number;
    onSort?: (key: string, direction: 'asc' | 'desc') => void;
    onExportPDF?: () => void;
    onExportExcel?: () => void;
    onCustomAction?: (label: string, row: any) => void;
    footer?: React.ReactNode;
    searchValue?: string;
    onSearch?: (value: string) => void;
    searchPlaceholder?: string;
}

const getNestedValue = (obj: any, key: string): any => {
    if (!obj || !key) return null;
    return key
        .split('.')
        .reduce(
            (acc, part) => (acc && acc[part] !== undefined ? acc[part] : null),
            obj,
        );
};

const cellExtra = (className?: string) =>
    (className ?? '')
        .split(/\s+/)
        .filter(
            (token) =>
                token &&
                token !== 'border' &&
                !/^p[xy]?-\d+(\.\d+)?$/.test(token),
        )
        .join(' ');

const formatCurrency = (value: any) =>
    new Intl.NumberFormat('en-KE', {
        style: 'currency',
        currency: 'KES',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number(value || 0));

const renderStatusBadge = (value: any) => {
    const status = String(value ?? '').toLowerCase();

    switch (status) {
        case 'completed':
        case 'posted':
        case 'received':
        case 'approved':
        case 'paid':
        case 'active':
            return (
                <Badge className="gap-1 border-0 bg-success/10 font-medium text-success capitalize hover:bg-success/15">
                    <Check size={12} /> {status}
                </Badge>
            );
        case 'pending':
        case 'draft':
        case 'void':
        case 'partial':
            return (
                <Badge className="gap-1 border-0 bg-warning/10 font-medium text-warning capitalize hover:bg-warning/15">
                    <Clock size={12} /> {status}
                </Badge>
            );
        case 'in_progress':
        case 'in-progress':
        case 'sent':
            return (
                <Badge className="gap-1 border-0 bg-chart-2/10 font-medium text-chart-2 capitalize hover:bg-chart-2/15">
                    <RotateCw size={12} /> {status.replace('_', ' ')}
                </Badge>
            );
        case 'cancelled':
        case 'failed':
        case 'denied':
        case 'unpaid':
        case 'overdue':
            return (
                <Badge className="gap-1 border-0 bg-destructive/10 font-medium text-destructive capitalize hover:bg-destructive/15">
                    <X size={12} /> {status}
                </Badge>
            );
        default:
            return (
                <Badge
                    variant="secondary"
                    className="border-0 bg-muted font-medium text-muted-foreground capitalize"
                >
                    {status || '—'}
                </Badge>
            );
    }
};

export const ReportTable: React.FC<ReportTableProps> = ({
    moduleName,
    columns,
    actions = [],
    data = [],
    from = 1,
    onSort,
    onExportPDF,
    onExportExcel,
    onCustomAction,
    footer,
    searchValue = '',
    onSearch,
    searchPlaceholder = 'Search…',
}) => {
    const [search, setSearch] = useState(searchValue);

    useEffect(() => {
        setSearch(searchValue);
    }, [searchValue]);

    useEffect(() => {
        setColumnVisibility(
            columns.reduce(
                (acc, col) => {
                    acc[col.key] = !col.defaultHidden;
                    return acc;
                },
                {} as Record<string, boolean>,
            ),
        );
        setSortConfig(null);
    }, [columns]);

    const [sortConfig, setSortConfig] = useState<{
        key: string;
        direction: 'asc' | 'desc';
    } | null>(null);
    const [columnVisibility, setColumnVisibility] = useState<
        Record<string, boolean>
    >(
        columns.reduce(
            (acc, col) => {
                acc[col.key] = !col.defaultHidden;
                return acc;
            },
            {} as Record<string, boolean>,
        ),
    );

    const visibleColumns = columns.filter((col) => columnVisibility[col.key]);

    const handleSort = (key: string) => {
        let direction: 'asc' | 'desc' = 'asc';
        if (sortConfig?.key === key && sortConfig.direction === 'asc')
            direction = 'desc';
        setSortConfig({ key, direction });
        if (onSort) onSort(key, direction);
    };

    const displayData = useMemo(() => {
        if (onSort || !sortConfig) return data;

        return [...data].sort((a, b) => {
            const left = getNestedValue(a, sortConfig.key);
            const right = getNestedValue(b, sortConfig.key);
            if (left < right) return sortConfig.direction === 'asc' ? -1 : 1;
            if (left > right) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });
    }, [data, sortConfig, onSort]);

    const totals = useMemo(() => {
        const results: Record<string, number> = {};
        columns.forEach((col) => {
            if (col.isTotalable) {
                results[col.key] = displayData.reduce((acc, row) => {
                    const value = parseFloat(getNestedValue(row, col.key));
                    return acc + (isNaN(value) ? 0 : value);
                }, 0);
            }
        });
        return results;
    }, [displayData, columns]);

    return (
        <div className="overflow-hidden card-surface">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary">
                        <FileText size={15} />
                    </span>
                    <h3 className="text-[13px] font-semibold tracking-wide text-foreground">
                        {moduleName}
                    </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {onSearch && (
                        <div className="relative w-full sm:w-56">
                            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                            <input
                                type="search"
                                value={search}
                                placeholder={searchPlaceholder}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault();
                                        onSearch(search.trim());
                                    }
                                }}
                                onBlur={() => {
                                    if (search.trim() !== searchValue) {
                                        onSearch(search.trim());
                                    }
                                }}
                                className="h-9 w-full rounded-md border border-border bg-card pr-8 pl-9 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-ring focus:outline-none"
                            />
                            {search !== '' && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch('');
                                        onSearch('');
                                    }}
                                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                                    aria-label="Clear search"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                    )}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-9 border-border text-foreground hover:bg-muted"
                            >
                                <Columns3 className="mr-1.5 h-3.5 w-3.5" />
                                Columns
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuLabel>
                                Toggle columns
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {columns.map((col) => (
                                <DropdownMenuCheckboxItem
                                    key={col.key}
                                    className="cursor-pointer capitalize"
                                    checked={!!columnVisibility[col.key]}
                                    onCheckedChange={() =>
                                        setColumnVisibility((prev) => ({
                                            ...prev,
                                            [col.key]: !prev[col.key],
                                        }))
                                    }
                                    disabled={col.isAction}
                                >
                                    {col.label}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>

                    {onExportExcel && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-9 border-border text-foreground hover:bg-muted"
                            onClick={onExportExcel}
                        >
                            <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
                            Excel
                        </Button>
                    )}
                    {onExportPDF && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-9 border-border text-foreground hover:bg-muted"
                            onClick={onExportPDF}
                        >
                            <FileText className="mr-1.5 h-3.5 w-3.5" />
                            PDF
                        </Button>
                    )}
                </div>
            </div>

            <div className="max-h-[70vh] w-full overflow-auto">
                <table className="w-full min-w-[900px] table-auto">
                    <thead>
                        <tr>
                            <th className="sticky top-0 z-10 w-12 border-b border-border bg-muted px-3 py-2.5 text-center text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                #
                            </th>
                            {visibleColumns.map((col) => {
                                const extra = cellExtra(col.className);
                                const centered = extra.includes('text-center');

                                return (
                                    <th
                                        key={col.key}
                                        onClick={() =>
                                            col.sortable && handleSort(col.key)
                                        }
                                        className={`sticky top-0 z-10 border-b border-border bg-muted px-4 py-2.5 text-[11px] font-semibold tracking-[0.06em] whitespace-nowrap text-muted-foreground uppercase ${centered ? 'text-center' : 'text-left'} ${extra} ${col.sortable ? 'cursor-pointer transition-colors select-none hover:text-foreground' : ''}`}
                                    >
                                        <div
                                            className={`flex items-center gap-1 ${centered ? 'justify-center' : 'justify-start'}`}
                                        >
                                            {col.label}
                                            {col.sortable && (
                                                <span className="opacity-70">
                                                    {sortConfig?.key ===
                                                    col.key ? (
                                                        sortConfig.direction ===
                                                        'asc' ? (
                                                            <ArrowUp
                                                                size={13}
                                                            />
                                                        ) : (
                                                            <ArrowDown
                                                                size={13}
                                                            />
                                                        )
                                                    ) : (
                                                        <ArrowUpDown
                                                            size={13}
                                                            className="opacity-50"
                                                        />
                                                    )}
                                                </span>
                                            )}
                                        </div>
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>

                    <tbody className="divide-y divide-border/70">
                        {displayData.length > 0 ? (
                            displayData.map((row, index) => (
                                <tr
                                    key={row.id ?? index}
                                    className="transition-colors hover:bg-muted/40"
                                >
                                    <td className="px-3 py-3 text-center text-[11px] font-medium text-muted-foreground tabular">
                                        {from + index}
                                    </td>
                                    {visibleColumns.map((col) => {
                                        const value = getNestedValue(
                                            row,
                                            col.key,
                                        );
                                        const extra = cellExtra(col.className);
                                        const centered =
                                            extra.includes('text-center');

                                        if (col.isAction) {
                                            return (
                                                <td
                                                    key={col.key}
                                                    className="px-4 py-3 text-center"
                                                >
                                                    <div className="flex items-center justify-center gap-1">
                                                        {actions.map(
                                                            (action, idx) => {
                                                                if (
                                                                    action.condition &&
                                                                    !action.condition(
                                                                        row,
                                                                    )
                                                                ) {
                                                                    return null;
                                                                }

                                                                const Icon =
                                                                    action.icon;

                                                                return (
                                                                    <button
                                                                        key={
                                                                            idx
                                                                        }
                                                                        type="button"
                                                                        onClick={() =>
                                                                            onCustomAction?.(
                                                                                action.label,
                                                                                row,
                                                                            )
                                                                        }
                                                                        className={
                                                                            action.className ??
                                                                            'rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
                                                                        }
                                                                        title={
                                                                            action.label
                                                                        }
                                                                    >
                                                                        <Icon
                                                                            size={
                                                                                16
                                                                            }
                                                                        />
                                                                        <span className="sr-only">
                                                                            {
                                                                                action.label
                                                                            }
                                                                        </span>
                                                                    </button>
                                                                );
                                                            },
                                                        )}
                                                    </div>
                                                </td>
                                            );
                                        }

                                        return (
                                            <td
                                                key={col.key}
                                                className={`px-4 py-3 text-[13px] text-foreground ${centered ? 'text-center' : 'text-left'} ${extra}`}
                                            >
                                                {col.type === 'currency' ? (
                                                    <span className="font-medium whitespace-nowrap tabular">
                                                        {formatCurrency(value)}
                                                    </span>
                                                ) : col.type === 'number' ? (
                                                    <span className="tabular">
                                                        {value === null ||
                                                        value === undefined ||
                                                        value === ''
                                                            ? '—'
                                                            : Number(
                                                                  value,
                                                              ).toLocaleString(
                                                                  'en-KE',
                                                              )}
                                                    </span>
                                                ) : col.type === 'date-time' ? (
                                                    <span className="whitespace-nowrap text-muted-foreground">
                                                        {value
                                                            ? new Date(
                                                                  value,
                                                              ).toLocaleDateString(
                                                                  'en-GB',
                                                                  {
                                                                      day: '2-digit',
                                                                      month: 'short',
                                                                      year: 'numeric',
                                                                  },
                                                              )
                                                            : '—'}
                                                    </span>
                                                ) : col.type === 'tag-status' ||
                                                  col.type === 'badge' ? (
                                                    <div
                                                        className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                                                    >
                                                        {renderStatusBadge(
                                                            value,
                                                        )}
                                                    </div>
                                                ) : (
                                                    (value ?? '—')
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td
                                    colSpan={visibleColumns.length + 1}
                                    className="px-4 py-14 text-center"
                                >
                                    <p className="text-sm font-semibold text-foreground">
                                        No data for these filters
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        Widen the period or clear a filter to
                                        see records.
                                    </p>
                                </td>
                            </tr>
                        )}
                    </tbody>

                    {displayData.length > 0 &&
                        Object.keys(totals).length > 0 && (
                            <tfoot className="border-t border-border bg-muted/50">
                                <tr>
                                    <td
                                        colSpan={1}
                                        className="px-3 py-3 text-right text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
                                    >
                                        Total
                                    </td>
                                    {visibleColumns.map((col) => (
                                        <td
                                            key={col.key}
                                            className={`px-4 py-3 text-[12.5px] font-semibold text-foreground ${cellExtra(col.className).includes('text-right') ? 'text-right' : 'text-center'}`}
                                        >
                                            {col.isTotalable
                                                ? col.type === 'currency'
                                                    ? formatCurrency(
                                                          totals[col.key],
                                                      )
                                                    : totals[
                                                          col.key
                                                      ].toLocaleString('en-KE')
                                                : ''}
                                        </td>
                                    ))}
                                </tr>
                            </tfoot>
                        )}
                </table>
            </div>

            {footer && <div className="border-t border-border">{footer}</div>}
        </div>
    );
};

export default ReportTable;
