/* eslint-disable react-hooks/rules-of-hooks */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BulkBar } from '@/components/module/bulk-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { SmartImage } from '@/components/ui/smart-image';
import { StatusPill } from '@/components/ui/status-pill';
import React, { useMemo, useState } from 'react'; // 🟢 Added useMemo
// 🟢 Added Arrow icons
import { hasPermission } from '@/utilis/authorization';
import { usePage } from '@inertiajs/react';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    Eye,
    FileDown,
    FileSpreadsheet,
    MoreHorizontal,
    Trash2,
    Upload,
} from 'lucide-react';

interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
}

export interface TableColumn<T extends TableRow = TableRow> {
    label: string;
    key: string;
    isImage?: boolean;
    isAction?: boolean;
    className?: string;
    type?:
        | string
        | 'multi-values'
        | 'tag-array'
        | 'boolean'
        | 'currency'
        | 'tag-status'
        | 'date-time'
        | 'identity'
        | 'stock-level';
    // Identity columns render an avatar + name with a mono subline (e.g. SKU)
    subKey?: string;
    imageKey?: string;
    defaultHidden?: boolean;
    isMandatory?: boolean;
    conditionalClass?: (row: T) => string;
    component?: React.ComponentType<{ data: T }>;
    sortable?: boolean; // 🟢 NEW: Enable sorting for specific columns
}

export interface ActionConfig<T extends TableRow = TableRow> {
    label: string;
    icon: any;
    route?: string;
    className?: string;
    permission?: string;
    conditionKey?: string;
    conditionValue?: string | number | boolean;
    conditionKeys?: string[];
    conditionValues?: (string | number | boolean)[];
    condition?: (row: T, currentUserContext: any) => boolean;
    tooltip?: string;
}

export interface TableRow {
    [key: string]: any;
    id: number;
}

export interface CustomTableProps<T extends TableRow = TableRow> {
    moduleName: string;
    columns: TableColumn<T>[];
    actions?: ActionConfig<T>[];
    data: T[];
    from?: number;
    onView?: (row: T) => void;
    onEdit?: (row: T) => void;
    onDelete?: (row: T) => void;
    onExportPDF?: (row: T) => void;
    onExportExcel?: (row: T) => void;
    onBulkDelete?: (ids: number[]) => void;
    onBulkExportPDF?: (ids: number[]) => void;
    onBulkExportExcel?: (ids: number[]) => void;
    onDownloadTemplate?: () => void;
    onFileSelected?: (file: File) => void;
    isModal?: boolean;
    filtered?: boolean;
    onClearFilters?: () => void;
    onCustomAction?: (label: string, row: T) => void;
    // Extra buttons for the selection bar (e.g. module-specific bulk flows).
    bulkActions?: React.ReactNode;
    bulkDeletePermission?: string;
    bulkExportPdfPermission?: string;
    bulkExportExcelPermission?: string;
    importPermission?: string;
    downloadTemplatePermission?: string;
    onSelectionChange?: (ids: number[]) => void;
    // 🟢 NEW: Optional server-side sort handler.
    // If not provided, sorting happens client-side on the current page data.
    onSort?: (key: string, direction: 'asc' | 'desc') => void;
    // Tighter horizontal padding so wide tables fit without scrolling.
    compact?: boolean;
    // Override the default minimum table width (use 'min-w-0' to fit).
    tableMinWidth?: string;
    // Open a record when its row is clicked (ignores controls inside the row).
    onRowClick?: (row: T) => void;
    // Hide the leading row-number column (keeps the selector).
    showIndex?: boolean;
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

// Column configs still carry legacy spacing, border and type-scale tokens.
// Strip them so every table shares one clean typographic surface; alignment
// and colour utilities (text-right, text-muted-foreground, …) survive.
const cellClass = (className?: string) =>
    (className ?? '')
        .split(/\s+/)
        .filter((token) => {
            if (!token) return false;
            if (token === 'border' || token.startsWith('border-')) return false;
            if (/^p[xytrbl]?-\d/.test(token)) return false;
            if (/^text-(xs|sm|base|lg|xl|2xl|3xl|4xl)$/.test(token))
                return false;
            if (token.startsWith('text-[')) return false;
            if (
                /^font-(mono|bold|semibold|medium|normal|black|extrabold)$/.test(
                    token,
                )
            )
                return false;
            return true;
        })
        .join(' ');

const money = (value: unknown) =>
    new Intl.NumberFormat('en-KE', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(Number(value || 0));

const formatDate = (value: unknown) => {
    const date = new Date(value as string);
    if (Number.isNaN(date.getTime())) return 'Invalid date';
    return date.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const toStorageUrl = (src?: string | null) => {
    if (!src) return '';
    if (
        src.startsWith('blob:') ||
        src.startsWith('http') ||
        src.startsWith('/storage/')
    )
        return src;
    return `/storage/${src.replace(/^storage\//, '').replace(/^\/+/, '')}`;
};

const initialsOf = (value: unknown) =>
    String(value ?? '')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('') || '?';

export const ComplexTable = <T extends TableRow>({
    moduleName,
    columns,
    actions = [],
    data,
    from = 1,
    onView,
    onEdit,
    onDelete,
    onExportPDF,
    onExportExcel,
    onBulkDelete,
    onBulkExportPDF,
    onBulkExportExcel,
    onDownloadTemplate,
    onFileSelected,
    onCustomAction,
    bulkActions,
    importPermission,
    downloadTemplatePermission,
    onSelectionChange,
    onSort, // 🟢 NEW
    filtered = false,
    onClearFilters,
    compact = false,
    tableMinWidth = 'min-w-[980px]',
    onRowClick,
    showIndex = true,
}: CustomTableProps<T>) => {
    const cellPad = compact ? 'px-3' : 'px-4';
    const { auth } = usePage<AuthPageProps>().props;
    const permissions: string[] = auth.permissions || [];
    const [selectedRows, setSelectedRows] = useState<number[]>([]);

    // 🟢 NEW: Sorting State
    const [sortConfig, setSortConfig] = useState<{
        key: string;
        direction: 'asc' | 'desc';
    } | null>(null);

    const [columnVisibility, setColumnVisibility] = useState<
        Record<string, boolean>
    >(
        columns.reduce(
            (acc, column) => {
                acc[column.key] =
                    column.isAction || column.isImage || !column.defaultHidden;
                return acc;
            },
            {} as Record<string, boolean>,
        ),
    );

    const toggleColumnVisibility = (key: string) => {
        setColumnVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    const visibleColumns = columns.filter(
        (column) => columnVisibility[column.key],
    );

    // 🟢 NEW: Sorting Logic
    const handleSort = (key: string) => {
        let direction: 'asc' | 'desc' = 'asc';

        if (
            sortConfig &&
            sortConfig.key === key &&
            sortConfig.direction === 'asc'
        ) {
            direction = 'desc';
        }

        setSortConfig({ key, direction });

        // If parent provided a handler, call it (Server-side sort)
        if (onSort) {
            onSort(key, direction);
        }
    };

    // 🟢 NEW: Processed Data (Handles Client-Side Sorting if onSort is missing)
    const displayData = useMemo(() => {
        // If onSort exists, we assume data passed in prop is already sorted by server
        if (onSort || !sortConfig) return data;

        // Otherwise, sort the current page data locally
        return [...data].sort((a, b) => {
            const valA = getNestedValue(a, sortConfig.key);
            const valB = getNestedValue(b, sortConfig.key);

            if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
            if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
            return 0;
        });
    }, [data, sortConfig, onSort]);

    const allSelected =
        displayData.length > 0 && selectedRows.length === displayData.length;

    const toggleSelectAll = () => {
        const newSelection = allSelected
            ? []
            : displayData.map((row) => row.id);
        setSelectedRows(newSelection);
        if (onSelectionChange) {
            onSelectionChange(newSelection);
        }
    };

    const toggleRowSelect = (id: number) => {
        const newSelection = selectedRows.includes(id)
            ? selectedRows.filter((rid) => rid !== id)
            : [...selectedRows, id];

        setSelectedRows(newSelection);
        if (onSelectionChange) {
            onSelectionChange(newSelection);
        }
    };

    const renderActionButtons = (row: T) => {
        const { inventoryConfig } = usePage<any>().props;
        const currentUserContext = inventoryConfig?.userContext || null;

        const permittedActions = actions.filter((action) => {
            if (
                action.permission &&
                !hasPermission(permissions, [action.permission])
            ) {
                return false;
            }

            if (typeof action.condition === 'function') {
                return action.condition(row, currentUserContext);
            }

            if (action.conditionKeys && action.conditionValues) {
                if (
                    action.conditionKeys.length !==
                    action.conditionValues.length
                ) {
                    return false;
                }
                return action.conditionKeys.every((key, i) => {
                    const rowValue = getNestedValue(row, key);
                    return rowValue === action.conditionValues![i];
                });
            }

            if (action.conditionKey && action.conditionValue !== undefined) {
                const rowValue = getNestedValue(row, action.conditionKey);
                return rowValue === action.conditionValue;
            }

            return true;
        });

        if (permittedActions.length === 0) return null;

        const handleAction = (label: string) => {
            switch (label) {
                case 'View':
                    onView?.(row);
                    break;
                case 'Edit':
                    onEdit?.(row);
                    break;
                case 'Delete':
                    onDelete?.(row);
                    break;
                case 'Export PDF':
                    onExportPDF?.(row);
                    break;
                case 'Export Excel':
                    onExportExcel?.(row);
                    break;
                default:
                    onCustomAction?.(label, row);
                    break;
            }
        };

        return (
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="Row actions"
                    >
                        <MoreHorizontal size={18} />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                    {permittedActions.map((action, index) => {
                        const IconComponent = action.icon as React.ElementType;
                        const isDelete = action.label === 'Delete';

                        return (
                            <DropdownMenuItem
                                key={index}
                                onSelect={() => handleAction(action.label)}
                                className={
                                    isDelete
                                        ? 'cursor-pointer gap-2 text-destructive focus:text-destructive'
                                        : 'cursor-pointer gap-2'
                                }
                            >
                                {IconComponent && <IconComponent size={16} />}
                                {action.label}
                            </DropdownMenuItem>
                        );
                    })}
                </DropdownMenuContent>
            </DropdownMenu>
        );
    };

    const renderStockPill = (row: T) => {
        const total = Number(row.stock_total ?? 0);
        const reorder = Number(row.reorder_total ?? 0);
        const isOut = total <= 0;
        const isLow = !isOut && reorder > 0 && total <= reorder;
        const label = isOut
            ? 'Out of stock'
            : isLow
              ? `${total} low`
              : `${total} in stock`;

        return (
            <StatusPill
                status={label}
                tone={isOut ? 'danger' : isLow ? 'warning' : 'success'}
            />
        );
    };

    const renderIdentity = (col: TableColumn<T>, row: T) => {
        const name = row[col.key] ?? '—';
        const image = col.imageKey ? row[col.imageKey] : null;
        const sub = col.subKey ? row[col.subKey] : null;

        return (
            <div className="flex min-w-0 items-center gap-3">
                {image ? (
                    <SmartImage
                        src={toStorageUrl(String(image))}
                        alt={String(name)}
                        fallback={String(name)}
                        fit="contain"
                        className="h-9 w-9 shrink-0 rounded-[9px] border border-border bg-secondary text-[15px] font-bold text-primary"
                        imgClassName="p-0.5"
                    />
                ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-secondary text-[11px] font-bold text-primary">
                        {initialsOf(name)}
                    </span>
                )}
                <div className="max-w-[160px] min-w-0">
                    <p
                        className="truncate text-[13px] leading-tight font-semibold text-foreground"
                        title={String(name)}
                    >
                        {name}
                    </p>
                    {sub && (
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                            {sub}
                        </p>
                    )}
                </div>
            </div>
        );
    };

    const renderMobileValue = (col: TableColumn<T>, row: T) => {
        const value = getNestedValue(row, col.key);

        if (col.component) {
            return <col.component data={row} />;
        }

        if (col.type === 'identity') {
            return renderIdentity(col, row);
        }

        if (col.type === 'stock-level') {
            return renderStockPill(row);
        }

        if (col.isImage) {
            return (
                <SmartImage
                    src={
                        typeof value === 'string'
                            ? value.startsWith('http') ||
                              value.startsWith('/storage/')
                                ? value
                                : `/storage/${value.replace(/^storage\//, '')}`
                            : null
                    }
                    alt="Image"
                    fit="contain"
                    className="h-10 w-10 rounded-lg border border-border"
                    imgClassName="p-0.5"
                />
            );
        }

        if (col.type === 'currency') {
            return (
                <span className="font-semibold text-foreground tabular">
                    <span className="mr-1 text-[10px] font-semibold tracking-wide text-muted-foreground">
                        KSh
                    </span>
                    {money(value)}
                </span>
            );
        }

        if (col.type === 'date-time') {
            return (
                <span className="tabular">
                    {value ? formatDate(value) : '—'}
                </span>
            );
        }

        if (col.type === 'boolean') {
            return (
                <StatusPill
                    status={value ? 'Active' : 'Inactive'}
                    tone={value ? 'success' : 'danger'}
                />
            );
        }

        if (col.type === 'tag-status') {
            return <StatusPill status={String(value ?? '')} />;
        }

        if (Array.isArray(value)) {
            return (
                <div className="flex flex-wrap gap-1">
                    {value.map((item, i) => (
                        <Badge
                            key={i}
                            variant="secondary"
                            className="border-0 bg-secondary font-medium text-secondary-foreground"
                        >
                            {typeof item === 'object'
                                ? item.label || item.name
                                : item}
                        </Badge>
                    ))}
                </div>
            );
        }

        if (value === null || value === undefined || value === '') {
            return <span className="text-muted-foreground/60">—</span>;
        }

        return <span>{String(value)}</span>;
    };

    const primaryColumn = visibleColumns.find(
        (column) =>
            !column.isAction &&
            !column.isImage &&
            column.key !== 'id' &&
            column.type !== 'currency' &&
            column.type !== 'date-time',
    );
    const mobileColumns = visibleColumns.filter(
        (column) =>
            !column.isAction &&
            !column.isImage &&
            column.key !== primaryColumn?.key,
    );
    const mobileImage = visibleColumns.find((column) => column.isImage);

    const handleBulkDeleteClick = () => {
        if (selectedRows.length === 0) return;
        if (onBulkDelete) onBulkDelete(selectedRows);
        setSelectedRows([]);
        if (onSelectionChange) onSelectionChange([]);
    };

    const handleBulkExportPDFClick = () => {
        if (selectedRows.length === 0) return;
        if (onBulkExportPDF) onBulkExportPDF(selectedRows);
    };

    const handleBulkExportExcelClick = () => {
        if (selectedRows.length === 0) return;
        if (onBulkExportExcel) onBulkExportExcel(selectedRows);
    };

    const moduleSlug = moduleName.toLowerCase().replace(/\s+/g, '_');
    const requiredTemplatePerm =
        downloadTemplatePermission || `${moduleSlug}_download_template`;
    const requiredImportPerm = importPermission || `${moduleSlug}_import`;
    const canDownloadTemplate =
        onDownloadTemplate &&
        hasPermission(permissions, [requiredTemplatePerm]);
    const canImport =
        onFileSelected && hasPermission(permissions, [requiredImportPerm]);
    const canBulkExportPdf = !!onBulkExportPDF;
    const canBulkExportExcel = !!onBulkExportExcel;
    const canBulkDelete = !!onBulkDelete;
    const anyBulkActionAvailable =
        canBulkExportPdf || canBulkExportExcel || canBulkDelete;

    return (
        <div className="overflow-hidden card-surface">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="text-[13px] font-semibold tracking-wide text-foreground">
                    {moduleName}
                </h3>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                size="sm"
                                variant="outline"
                                className="border-border text-foreground hover:bg-muted"
                            >
                                <Eye className="mr-2 h-4 w-4" /> Columns
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-[200px]">
                            <DropdownMenuLabel>
                                Toggle Columns
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {columns.map((column) => (
                                <DropdownMenuCheckboxItem
                                    key={column.key}
                                    className="cursor-pointer capitalize"
                                    checked={!!columnVisibility[column.key]}
                                    onCheckedChange={() =>
                                        toggleColumnVisibility(column.key)
                                    }
                                    disabled={
                                        column.isAction ||
                                        column.isImage ||
                                        column.type === 'identity'
                                    }
                                >
                                    {column.label}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                    {canDownloadTemplate && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="border-primary/40 text-secondary-foreground hover:bg-secondary"
                            onClick={onDownloadTemplate}
                        >
                            <FileDown className="mr-2 h-4 w-4" /> Template
                        </Button>
                    )}
                    {canImport && (
                        <Button
                            size="sm"
                            className="bg-primary text-primary-foreground hover:bg-primary/90"
                            onClick={() =>
                                document
                                    .getElementById('import-file-input')
                                    ?.click()
                            }
                        >
                            <Upload className="mr-2 h-4 w-4" /> Import file
                        </Button>
                    )}
                    {canImport && (
                        <input
                            type="file"
                            id="import-file-input"
                            accept=".xlsx, .csv"
                            className="hidden"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                    onFileSelected(file);
                                    e.target.value = '';
                                }
                            }}
                        />
                    )}
                </div>
            </div>
            <div className="divide-y divide-border/70 md:hidden">
                {displayData.length > 0 ? (
                    displayData.map((row, index) => {
                        const isSelected = selectedRows.includes(row.id);
                        return (
                            <article
                                key={row.id}
                                className={`px-4 py-3.5 ${isSelected ? 'bg-secondary/50' : ''}`}
                            >
                                <div className="flex items-start gap-3">
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleRowSelect(row.id)}
                                        aria-label={`Select row ${from + index}`}
                                        className="mt-0.5 h-4 w-4 cursor-pointer rounded accent-primary"
                                    />
                                    {mobileImage &&
                                        renderMobileValue(mobileImage, row)}
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-[13px] font-semibold text-foreground">
                                            {primaryColumn
                                                ? renderMobileValue(
                                                      primaryColumn,
                                                      row,
                                                  )
                                                : `#${from + index}`}
                                        </div>
                                        {primaryColumn?.type !== 'identity' && (
                                            <p className="mt-0.5 text-[11px] text-muted-foreground tabular">
                                                Row {from + index}
                                            </p>
                                        )}
                                    </div>
                                    {renderActionButtons(row)}
                                </div>
                                {mobileColumns.length > 0 && (
                                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                                        {mobileColumns.map((column) => (
                                            <div
                                                key={column.key}
                                                className="min-w-0"
                                            >
                                                <dt className="text-[10px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                                                    {column.label}
                                                </dt>
                                                <dd className="mt-0.5 text-[13px] break-words text-foreground">
                                                    {renderMobileValue(
                                                        column,
                                                        row,
                                                    )}
                                                </dd>
                                            </div>
                                        ))}
                                    </dl>
                                )}
                            </article>
                        );
                    })
                ) : (
                    <EmptyState
                        filtered={filtered}
                        action={
                            filtered && onClearFilters ? (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8"
                                    onClick={onClearFilters}
                                >
                                    Clear filters
                                </Button>
                            ) : undefined
                        }
                    />
                )}
            </div>
            <div className="hidden max-h-[70vh] w-full overflow-auto md:block">
                <table className={`w-full ${tableMinWidth} table-auto`}>
                    <thead>
                        <tr>
                            <th
                                className={`sticky top-0 left-0 z-20 w-10 border-b border-border bg-card ${cellPad} py-2.5 text-center`}
                            >
                                <input
                                    type="checkbox"
                                    checked={allSelected}
                                    onChange={toggleSelectAll}
                                    className="h-4 w-4 cursor-pointer rounded accent-primary"
                                />
                            </th>
                            {showIndex && (
                                <th className="sticky top-0 z-10 border-b border-border bg-card px-2 py-2.5 text-center text-[10px] font-semibold tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
                                    #
                                </th>
                            )}
                            {visibleColumns.map((column) => {
                                const extra = cellClass(column.className);
                                const centered = extra.includes('text-center');

                                return (
                                    <th
                                        key={column.key}
                                        className={`sticky top-0 z-10 border-b border-border bg-card ${cellPad} py-2.5 text-[10px] font-semibold tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase ${centered ? 'text-center' : 'text-left'} ${extra} ${column.sortable ? 'cursor-pointer transition-colors select-none hover:text-foreground' : ''}`}
                                        onClick={() =>
                                            column.sortable &&
                                            handleSort(column.key)
                                        }
                                    >
                                        <div
                                            className={`flex items-center gap-1 ${centered ? 'justify-center' : 'justify-start'}`}
                                        >
                                            {column.label}
                                            {column.sortable && (
                                                <span className="opacity-70">
                                                    {sortConfig?.key ===
                                                    column.key ? (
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
                        {displayData.length > 0 ? ( // 🟢 UPDATED: Use displayData
                            displayData.map((row, index) => {
                                const isSelected = selectedRows.includes(
                                    row.id,
                                );
                                const rowConditionalClass = visibleColumns
                                    .map(
                                        (col) =>
                                            col.conditionalClass?.(row) || '',
                                    )
                                    .join(' ');
                                return (
                                    <tr
                                        key={row.id}
                                        onClick={
                                            onRowClick
                                                ? (event) => {
                                                      const target =
                                                          event.target;
                                                      if (
                                                          target instanceof
                                                              HTMLElement &&
                                                          target.closest(
                                                              'input, button, a, select, [role="menuitem"], [role="checkbox"]',
                                                          )
                                                      )
                                                          return;
                                                      onRowClick(row);
                                                  }
                                                : undefined
                                        }
                                        onKeyDown={
                                            onRowClick
                                                ? (event) => {
                                                      if (
                                                          event.key ===
                                                              'Enter' ||
                                                          event.key === ' '
                                                      ) {
                                                          event.preventDefault();
                                                          onRowClick(row);
                                                      }
                                                  }
                                                : undefined
                                        }
                                        tabIndex={onRowClick ? 0 : undefined}
                                        className={`group transition-colors ${onRowClick ? 'cursor-pointer focus-visible:bg-muted/40 focus-visible:outline-none' : ''} ${isSelected ? 'bg-secondary/50' : 'hover:bg-muted/40'} ${rowConditionalClass}`}
                                    >
                                        <td
                                            className={`sticky left-0 z-10 ${cellPad} py-3 text-center ${isSelected ? 'bg-secondary/50' : 'bg-card group-hover:bg-muted/40'}`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() =>
                                                    toggleRowSelect(row.id)
                                                }
                                                className="h-4 w-4 cursor-pointer rounded accent-primary"
                                            />
                                        </td>
                                        {showIndex && (
                                            <td className="px-2 py-3 text-center text-[11px] font-medium text-muted-foreground tabular">
                                                {from + index}
                                            </td>
                                        )}
                                        {visibleColumns.map((col) => {
                                            const cellValue = getNestedValue(
                                                row,
                                                col.key,
                                            );
                                            const extra = cellClass(
                                                col.className,
                                            );
                                            const centered =
                                                extra.includes('text-center');
                                            const alignClass = centered
                                                ? 'text-center'
                                                : 'text-left';
                                            return (
                                                <td
                                                    key={col.key}
                                                    className={`${cellPad} py-3 text-[13px] text-foreground ${alignClass} ${extra}`}
                                                >
                                                    {col.isImage ? (
                                                        <div
                                                            className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                                                        >
                                                            <SmartImage
                                                                src={
                                                                    typeof cellValue ===
                                                                    'string'
                                                                        ? cellValue.startsWith(
                                                                              'http',
                                                                          ) ||
                                                                          cellValue.startsWith(
                                                                              '/storage/',
                                                                          )
                                                                            ? cellValue
                                                                            : `/storage/${cellValue.replace(/^storage\//, '')}`
                                                                        : null
                                                                }
                                                                alt="Image"
                                                                fit="contain"
                                                                className="h-11 w-11 rounded-lg border border-border"
                                                                imgClassName="p-0.5"
                                                            />
                                                        </div>
                                                    ) : col.isAction ? (
                                                        renderActionButtons(row)
                                                    ) : col.component ? (
                                                        <col.component
                                                            data={row}
                                                        />
                                                    ) : col.type ===
                                                      'identity' ? (
                                                        renderIdentity(col, row)
                                                    ) : col.type ===
                                                      'stock-level' ? (
                                                        <div
                                                            className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                                                        >
                                                            {renderStockPill(
                                                                row,
                                                            )}
                                                        </div>
                                                    ) : col.type ===
                                                          'multi-values' &&
                                                      Array.isArray(
                                                          cellValue,
                                                      ) ? (
                                                        <div className="flex flex-wrap justify-center gap-1">
                                                            {cellValue.map(
                                                                (
                                                                    item:
                                                                        | {
                                                                              label: string;
                                                                              name: string;
                                                                          }
                                                                        | string,
                                                                    i: number,
                                                                ) => (
                                                                    <Badge
                                                                        key={i}
                                                                        variant="secondary"
                                                                        className="border-0 bg-secondary font-medium text-secondary-foreground"
                                                                    >
                                                                        {typeof item ===
                                                                        'object'
                                                                            ? item.label ||
                                                                              item.name
                                                                            : item}
                                                                    </Badge>
                                                                ),
                                                            )}
                                                        </div>
                                                    ) : col.type ===
                                                          'tag-array' &&
                                                      Array.isArray(
                                                          cellValue,
                                                      ) ? (
                                                        <div className="flex flex-wrap justify-center gap-1">
                                                            {(
                                                                cellValue as string[]
                                                            ).map(
                                                                (
                                                                    tag: string,
                                                                    i: number,
                                                                ) => (
                                                                    <Badge
                                                                        key={i}
                                                                        variant="secondary"
                                                                        className="border-0 bg-secondary font-medium text-secondary-foreground"
                                                                    >
                                                                        {tag}
                                                                    </Badge>
                                                                ),
                                                            )}
                                                        </div>
                                                    ) : col.type ===
                                                      'currency' ? (
                                                        <span className="font-medium whitespace-nowrap text-foreground tabular">
                                                            <span className="mr-1 text-[10px] font-semibold tracking-wide text-muted-foreground">
                                                                KSh
                                                            </span>
                                                            {money(cellValue)}
                                                        </span>
                                                    ) : col.type ===
                                                      'boolean' ? (
                                                        <div
                                                            className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                                                        >
                                                            <StatusPill
                                                                status={
                                                                    cellValue
                                                                        ? 'Active'
                                                                        : 'Inactive'
                                                                }
                                                                tone={
                                                                    cellValue
                                                                        ? 'success'
                                                                        : 'danger'
                                                                }
                                                            />
                                                        </div>
                                                    ) : col.type ===
                                                      'tag-status' ? (
                                                        <div
                                                            className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                                                        >
                                                            <StatusPill
                                                                status={String(
                                                                    cellValue ??
                                                                        '',
                                                                )}
                                                            />
                                                        </div>
                                                    ) : col.type ===
                                                      'date-time' ? (
                                                        cellValue ? (
                                                            (() => {
                                                                try {
                                                                    const date =
                                                                        new Date(
                                                                            cellValue,
                                                                        );
                                                                    if (
                                                                        isNaN(
                                                                            date.getTime(),
                                                                        )
                                                                    )
                                                                        return (
                                                                            <span className="text-destructive italic">
                                                                                Invalid
                                                                                Date
                                                                            </span>
                                                                        );
                                                                    return date.toLocaleDateString(
                                                                        'en-GB',
                                                                        {
                                                                            day: '2-digit',
                                                                            month: 'short',
                                                                            year: 'numeric',
                                                                            hour: '2-digit',
                                                                            minute: '2-digit',
                                                                        },
                                                                    );
                                                                    // eslint-disable-next-line @typescript-eslint/no-unused-vars
                                                                } catch (e) {
                                                                    return (
                                                                        <span className="text-destructive italic">
                                                                            Error
                                                                        </span>
                                                                    );
                                                                }
                                                            })()
                                                        ) : (
                                                            <span className="text-muted-foreground/60 italic">
                                                                Not provided
                                                            </span>
                                                        )
                                                    ) : (
                                                        (cellValue ?? (
                                                            <span className="text-muted-foreground/60 italic">
                                                                Not provided
                                                            </span>
                                                        ))
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                );
                            })
                        ) : (
                            <tr>
                                <td
                                    colSpan={
                                        visibleColumns.length +
                                        (showIndex ? 2 : 1)
                                    }
                                >
                                    <EmptyState
                                        filtered={filtered}
                                        action={
                                            filtered && onClearFilters ? (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-8"
                                                    onClick={onClearFilters}
                                                >
                                                    Clear filters
                                                </Button>
                                            ) : undefined
                                        }
                                    />
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            {selectedRows.length > 0 && anyBulkActionAvailable && (
                <BulkBar
                    count={selectedRows.length}
                    onClear={() => {
                        setSelectedRows([]);
                        if (onSelectionChange) onSelectionChange([]);
                    }}
                >
                    {canBulkExportPdf && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-border"
                            onClick={handleBulkExportPDFClick}
                        >
                            <FileDown size={14} />
                            Export PDF
                        </Button>
                    )}
                    {canBulkExportExcel && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-border"
                            onClick={handleBulkExportExcelClick}
                        >
                            <FileSpreadsheet size={14} />
                            Export Excel
                        </Button>
                    )}
                    {canBulkDelete && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={handleBulkDeleteClick}
                        >
                            <Trash2 size={14} />
                            Delete
                        </Button>
                    )}
                    {bulkActions}
                </BulkBar>
            )}
        </div>
    );
};

export default ComplexTable;
