/* eslint-disable @typescript-eslint/no-explicit-any */
import { BulkBar } from '@/components/module/bulk-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { SmartImage } from '@/components/ui/smart-image';
import { StatusPill } from '@/components/ui/status-pill';
import { hasPermission } from '@/utilis/authorization';
import { usePage } from '@inertiajs/react';
import * as LucideIcons from 'lucide-react';
import {
    FileDown,
    FileSpreadsheet,
    MoreHorizontal,
    Trash2,
    Upload,
} from 'lucide-react';
import React, { useState } from 'react';

interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
}

type BadgeTone = 'success' | 'warning' | 'info' | 'danger' | 'neutral';

export interface TableColumn {
    label: string;
    key: string;
    isImage?: boolean;
    isAction?: boolean;
    className?: string;
    subKey?: string;
    badgeKey?: string;
    imageKey?: string;
    // (string & {}) keeps editor autocomplete for the known literals while still
    // accepting arbitrary strings defined inline in page components.
    type?:
        | 'text'
        | 'currency'
        | 'boolean'
        | 'flag'
        | 'flags'
        | 'badge'
        | 'multi-values'
        | 'date'
        | 'identity'
        | 'status'
        | (string & {});
    trueLabel?: string;
    falseLabel?: string;
    falseTone?: BadgeTone;
    // Colour each badge by its value, e.g. { warehouse: 'info', retail: 'success' }
    badgeTones?: Record<string, BadgeTone>;
    // Compact cluster of ability chips rendered from one row (type: 'flags')
    flags?: {
        key: string;
        label: string;
        offLabel?: string;
        tone?: BadgeTone;
    }[];
}

export interface ActionConfig {
    label: string;
    icon: any;
    route?: string;
    className?: string;
    permission?: string;
    // Row-level gate for actions that only apply to certain states (e.g. drafts).
    visible?: (row: any) => boolean;
}

export interface TableRow {
    [key: string]: any;
    id: number;
}

export interface CustomTableProps<T extends TableRow = TableRow> {
    moduleName?: string;
    columns: TableColumn[];
    actions?: ActionConfig[];
    data: T[];
    from?: number;
    onView?: (row: T) => void;
    onEdit?: (row: T) => void;
    onDelete?: (row: T) => void;
    onExportPDF?: (row: T) => void;
    onExportExcel?: (row: T) => void;
    // Receives action labels the shared table does not handle itself (e.g. History).
    onCustomAction?: (label: string, row: T) => void;
    onBulkDelete?: (ids: number[]) => void;
    onBulkExportPDF?: (ids: number[]) => void;
    onBulkExportExcel?: (ids: number[]) => void;
    onDownloadTemplate?: () => void;
    onFileSelected?: (file: File) => void;

    importPermission?: string;
    downloadTemplatePermission?: string;
    bulkDeletePermission?: string;
    bulkExportPdfPermission?: string;
    bulkExportExcelPermission?: string;

    onDateFilterChange?: (from: string | null, to: string | null) => void;
    isModal?: boolean;
    CustomRenderer?: React.ComponentType<{ item: T; column: TableColumn }>;
    showTitle?: boolean;
    footer?: React.ReactNode;
    // Tables with many columns can opt out of the default minimum width so the
    // layout fits instead of forcing a horizontal scrollbar.
    tableMinWidth?: string;
    // Tighter horizontal cell padding so wide tables fit without scrolling.
    compact?: boolean;
    // Locks column widths to their declared sizes so truncation, not scrolling,
    // absorbs narrow viewports.
    tableFixed?: boolean;
    // Row numbers are not data; tables that need every pixel can drop them.
    showRowNumber?: boolean;
}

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

const formatDisplayDate = (value: unknown) => {
    if (!value) return '—';
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(date);
};

// Column configs still carry legacy `p-4 border` tokens; normalise them so
// every table shares one clean, borderless surface.
const cellClass = (className?: string) =>
    (className ?? '')
        .split(/\s+/)
        .filter(
            (token) =>
                token &&
                token !== 'border' &&
                !/^p[xy]?-\d+(\.\d+)?$/.test(token) &&
                !/^(text-(xs|sm|base|lg)|font-(mono|bold|semibold))$/.test(
                    token,
                ),
        )
        .join(' ');

const initialsOf = (value: unknown) => {
    const text = String(value ?? '').trim();
    if (!text) return '—';
    return (
        text
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? '')
            .join('') || '—'
    );
};

const statusText = (value: unknown) => {
    if (typeof value === 'boolean') return value ? 'Active' : 'Inactive';
    if (value === null || value === undefined || value === '') return '—';
    return String(value).replace(/_/g, ' ');
};

export const CustomTable = <T extends TableRow>({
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
    onCustomAction,
    onBulkDelete,
    onBulkExportPDF,
    onBulkExportExcel,
    onDownloadTemplate,
    onFileSelected,
    importPermission,
    downloadTemplatePermission,
    onDateFilterChange,
    CustomRenderer,
    showTitle = true,
    footer,
    tableMinWidth = 'min-w-[880px]',
    compact = false,
    tableFixed = false,
    showRowNumber = true,
}: CustomTableProps<T>) => {
    const cellPad = compact ? 'px-3' : 'px-4';
    const { auth } = usePage<AuthPageProps>().props;
    const permissions: string[] = auth.permissions || [];

    const moduleSlug = (moduleName?.toLowerCase() || 'unknown').replace(
        /\s+/g,
        '-',
    );

    const [selectedRows, setSelectedRows] = useState<number[]>([]);
    const allSelected = data.length > 0 && selectedRows.length === data.length;

    const toggleSelectAll = () => {
        setSelectedRows(allSelected ? [] : data.map((row) => row.id));
    };

    const toggleRowSelect = (id: number) => {
        setSelectedRows((prev) =>
            prev.includes(id)
                ? prev.filter((rid) => rid !== id)
                : [...prev, id],
        );
    };

    const rowClickable = !!onView;

    const shouldIgnoreRowClick = (target: EventTarget | null) => {
        if (!(target instanceof Element)) return false;
        return !!target.closest(
            'button, a, input, select, textarea, label, [role="menu"], [role="menuitem"], [data-row-click="ignore"]',
        );
    };

    const handleRowClick = (row: T, event: React.MouseEvent) => {
        if (!rowClickable || shouldIgnoreRowClick(event.target)) return;
        const selection = window.getSelection();
        if (selection && selection.toString().trim().length > 0) return;
        onView?.(row);
    };

    const handleRowKeyDown = (row: T, event: React.KeyboardEvent) => {
        if (!rowClickable) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (shouldIgnoreRowClick(event.target)) return;
        event.preventDefault();
        onView?.(row);
    };

    const renderActionButtons = (row: T) => {
        const permittedActions = actions.filter(
            (action) =>
                (!action.visible || action.visible(row)) &&
                (!action.permission ||
                    hasPermission(permissions, [action.permission])),
        );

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
                        className="h-7 w-7 p-0 text-muted-foreground hover:bg-secondary hover:text-foreground"
                        aria-label="Row actions"
                    >
                        <MoreHorizontal size={17} />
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
                                        ? 'cursor-pointer gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive'
                                        : 'cursor-pointer gap-2'
                                }
                            >
                                {IconComponent && <IconComponent size={15} />}
                                {action.label}
                            </DropdownMenuItem>
                        );
                    })}
                </DropdownMenuContent>
            </DropdownMenu>
        );
    };

    const handleBulkDeleteClick = () => {
        if (selectedRows.length === 0) return;
        if (onBulkDelete) onBulkDelete(selectedRows);
        setSelectedRows([]);
    };

    const handleBulkExportPDFClick = () => {
        if (selectedRows.length === 0) return;
        if (onBulkExportPDF) onBulkExportPDF(selectedRows);
    };

    const handleBulkExportExcelClick = () => {
        if (selectedRows.length === 0) return;
        if (onBulkExportExcel) onBulkExportExcel(selectedRows);
    };

    const [dateFrom, setDateFrom] = useState<string>('');
    const [dateTo, setDateTo] = useState<string>('');

    const handleApplyDateFilter = () => {
        if (onDateFilterChange) {
            onDateFilterChange(dateFrom || null, dateTo || null);
        }
    };

    const handleResetDateFilter = () => {
        setDateFrom('');
        setDateTo('');
        if (onDateFilterChange) {
            onDateFilterChange(null, null);
        }
    };

    const requiredTemplatePerm =
        downloadTemplatePermission || `${moduleSlug}_download_template`;
    const requiredImportPerm = importPermission || `${moduleSlug}_import`;

    const canDownloadTemplate =
        onDownloadTemplate &&
        hasPermission(permissions, [requiredTemplatePerm]);
    const canImport =
        onFileSelected && hasPermission(permissions, [requiredImportPerm]);

    const showUtilityBar =
        !!onDateFilterChange || !!canDownloadTemplate || !!canImport;

    const renderCellValue = (col: TableColumn, row: T) => {
        const extra = cellClass(col.className);
        const centered = extra.includes('text-center');
        const alignClass = centered ? 'text-center' : 'text-left';

        if (col.isAction) {
            return renderActionButtons(row);
        }

        if (CustomRenderer) {
            return <CustomRenderer item={row} column={col} />;
        }

        if (col.isImage) {
            return (
                <div
                    className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                >
                    <SmartImage
                        src={
                            row[col.key]
                                ? toStorageUrl(String(row[col.key]))
                                : null
                        }
                        alt="Image"
                        fit="contain"
                        className="h-10 w-10 rounded-[9px] border border-border"
                        imgClassName="p-0.5"
                    />
                </div>
            );
        }

        if (col.type === 'identity') {
            const code = col.subKey ? row[col.subKey] : null;
            const badge = col.badgeKey ? row[col.badgeKey] : null;
            const imageSrc = col.imageKey ? row[col.imageKey] : null;

            return (
                <div className="flex min-w-0 items-center gap-3">
                    {col.imageKey ? (
                        <SmartImage
                            src={
                                imageSrc ? toStorageUrl(String(imageSrc)) : null
                            }
                            alt={String(row[col.key] ?? '')}
                            fallback={String(row[col.key] ?? '')}
                            fit="contain"
                            className="h-8 w-8 shrink-0 rounded-[9px] border border-border bg-secondary text-[15px] font-bold text-primary"
                            imgClassName="p-0.5"
                        />
                    ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-secondary text-[11px] font-bold text-primary">
                            {initialsOf(row[col.key])}
                        </span>
                    )}
                    <div className="min-w-0">
                        <p className="truncate text-[13px] leading-tight font-semibold text-foreground">
                            {row[col.key] ?? '—'}
                        </p>
                        {(code || badge) && (
                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                                {code && (
                                    <p className="truncate font-mono text-[10px] tracking-[0.02em] text-muted-foreground">
                                        {code}
                                    </p>
                                )}
                                {badge && (
                                    <StatusPill
                                        status={String(badge).replace(
                                            /_/g,
                                            ' ',
                                        )}
                                        tone={
                                            col.badgeTones?.[
                                                String(badge).toLowerCase()
                                            ]
                                        }
                                        className="h-[17px] gap-1 px-1.5 text-[9px] tracking-[0.06em] uppercase"
                                    />
                                )}
                            </div>
                        )}
                    </div>
                </div>
            );
        }

        if (col.type === 'status') {
            const raw = row[col.key];
            const label = statusText(raw);
            if (label === '—') {
                return (
                    <span className="text-muted-foreground/60 italic">—</span>
                );
            }
            return (
                <StatusPill
                    status={label}
                    tone={col.badgeTones?.[label.toLowerCase()]}
                />
            );
        }

        if (col.type === 'badge') {
            const raw = row[col.key];
            if (raw === null || raw === undefined || raw === '') {
                return (
                    <span className="text-muted-foreground/60 italic">—</span>
                );
            }
            return (
                <div
                    className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                >
                    <StatusPill
                        status={String(raw).replace(/_/g, ' ')}
                        tone={col.badgeTones?.[String(raw).toLowerCase()]}
                    />
                </div>
            );
        }

        if (col.type === 'flags' && Array.isArray(col.flags)) {
            return (
                <div
                    className={`flex flex-col gap-1 ${centered ? 'items-center' : 'items-start'}`}
                >
                    {col.flags.map((flag) => {
                        const active = !!row[flag.key];

                        return (
                            <StatusPill
                                key={flag.key}
                                status={
                                    active
                                        ? flag.label
                                        : (flag.offLabel ?? flag.label)
                                }
                                tone={
                                    active
                                        ? (flag.tone ?? 'success')
                                        : 'neutral'
                                }
                                className="h-[19px] px-2 text-[9.5px] tracking-[0.04em]"
                            />
                        );
                    })}
                </div>
            );
        }

        if (col.type === 'date') {
            return (
                <span className="whitespace-nowrap text-muted-foreground tabular">
                    {formatDisplayDate(row[col.key])}
                </span>
            );
        }

        if (col.type === 'multi-values' && Array.isArray(row[col.key])) {
            return (
                <div
                    className={`flex flex-wrap gap-1 ${
                        centered ? 'justify-center' : 'justify-start'
                    }`}
                >
                    {row[col.key].map((permission: any, i: number) => (
                        <Badge
                            key={i}
                            variant="secondary"
                            className="border-0 bg-secondary font-medium text-secondary-foreground"
                        >
                            {permission.label || permission.name}
                        </Badge>
                    ))}
                </div>
            );
        }

        if (col.type === 'currency') {
            return (
                <span className="font-medium whitespace-nowrap text-foreground tabular">
                    <span className="mr-1 text-[10px] font-semibold tracking-wide text-muted-foreground">
                        KSH
                    </span>
                    {Number(row[col.key] ?? 0).toFixed(2)}
                </span>
            );
        }

        if (col.type === 'boolean') {
            const active = !!row[col.key];
            return (
                <div
                    className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                >
                    <StatusPill status={active ? 'Active' : 'Inactive'} />
                </div>
            );
        }

        if (col.type === 'flag') {
            const active = !!row[col.key];
            return (
                <div
                    className={`flex ${centered ? 'justify-center' : 'justify-start'}`}
                >
                    <StatusPill
                        status={
                            active
                                ? (col.trueLabel ?? 'Yes')
                                : (col.falseLabel ?? 'No')
                        }
                        tone={active ? 'success' : (col.falseTone ?? 'neutral')}
                    />
                </div>
            );
        }

        const value = row[col.key];
        const sub = col.subKey ? row[col.subKey] : null;

        if (sub) {
            return (
                <div className="min-w-0">
                    <p className="truncate text-[12.5px] leading-tight text-foreground">
                        {value ?? '—'}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[10px] tracking-[0.02em] text-muted-foreground">
                        {sub}
                    </p>
                </div>
            );
        }

        return (
            <span className={alignClass}>
                {value ?? (
                    <span className="text-muted-foreground/60 italic">—</span>
                )}
            </span>
        );
    };

    const mobileFields = columns.filter(
        (col) => !col.isAction && col.type !== 'identity' && col.key !== '#',
    );
    const identityColumn = columns.find((col) => col.type === 'identity');

    return (
        <div className="overflow-hidden card-surface">
            {showUtilityBar && (
                <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    {showTitle ? (
                        <h3 className="text-[13px] font-semibold tracking-wide text-foreground">
                            {moduleName || 'Data Table'}
                        </h3>
                    ) : (
                        <span className="hidden sm:block" />
                    )}

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        {onDateFilterChange && (
                            <div className="flex flex-wrap items-center gap-1 sm:border-r sm:border-border sm:pr-2">
                                <input
                                    type="date"
                                    value={dateFrom}
                                    onChange={(e) =>
                                        setDateFrom(e.target.value)
                                    }
                                    className="h-9 w-[8.25rem] rounded-[10px] border border-border bg-card px-2 text-sm focus:border-primary focus:ring-1 focus:ring-primary/20 sm:w-auto"
                                />
                                <span className="text-muted-foreground">
                                    to
                                </span>
                                <input
                                    type="date"
                                    value={dateTo}
                                    onChange={(e) => setDateTo(e.target.value)}
                                    className="h-9 w-[8.25rem] rounded-[10px] border border-border bg-card px-2 text-sm focus:border-primary focus:ring-1 focus:ring-primary/20 sm:w-auto"
                                />
                                <Button
                                    size="sm"
                                    className="h-9"
                                    onClick={handleApplyDateFilter}
                                    disabled={!dateFrom && !dateTo}
                                >
                                    Filter
                                </Button>
                                {(dateFrom || dateTo) && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-9 text-muted-foreground"
                                        onClick={handleResetDateFilter}
                                    >
                                        <LucideIcons.X size={16} />
                                    </Button>
                                )}
                            </div>
                        )}

                        {canDownloadTemplate && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="border-primary/40 text-secondary-foreground hover:bg-secondary"
                                onClick={onDownloadTemplate}
                            >
                                <FileDown className="mr-2 h-4 w-4" />
                                Template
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
                                <Upload className="mr-2 h-4 w-4" />
                                Import file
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
            )}

            <div className="hidden max-h-[70vh] w-full overflow-auto md:block">
                <table
                    className={`w-full ${tableMinWidth} ${tableFixed ? 'table-fixed' : 'table-auto'}`}
                >
                    <thead>
                        <tr>
                            <th
                                className={`sticky top-0 left-0 z-20 w-11 border-b border-border bg-card ${cellPad} py-3 text-center`}
                            >
                                <input
                                    type="checkbox"
                                    checked={allSelected}
                                    onChange={toggleSelectAll}
                                    aria-label="Select all rows"
                                    className="h-4 w-4 cursor-pointer rounded-[4px] accent-primary"
                                />
                            </th>
                            {showRowNumber && (
                                <th className="sticky top-0 z-10 border-b border-border bg-card px-2 py-3 text-center text-[10px] font-semibold tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
                                    #
                                </th>
                            )}
                            {columns.map((column) => {
                                const extra = cellClass(column.className);
                                const centered = extra.includes('text-center');

                                return (
                                    <th
                                        key={column.key}
                                        className={`sticky top-0 z-10 border-b border-border bg-card ${cellPad} py-3 text-[10px] font-semibold tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase ${
                                            centered
                                                ? 'text-center'
                                                : 'text-left'
                                        } ${extra}`}
                                    >
                                        {column.label}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>

                    <tbody>
                        {data.length > 0 ? (
                            data.map((row, index) => {
                                const isSelected = selectedRows.includes(
                                    row.id,
                                );

                                return (
                                    <tr
                                        key={row.id}
                                        onClick={
                                            rowClickable
                                                ? (event) =>
                                                      handleRowClick(row, event)
                                                : undefined
                                        }
                                        onKeyDown={
                                            rowClickable
                                                ? (event) =>
                                                      handleRowKeyDown(
                                                          row,
                                                          event,
                                                      )
                                                : undefined
                                        }
                                        tabIndex={rowClickable ? 0 : undefined}
                                        className={`group border-b border-border/70 transition-colors last:border-b-0 ${
                                            isSelected
                                                ? 'bg-secondary/60'
                                                : 'hover:bg-secondary/30'
                                        } ${rowClickable ? 'cursor-pointer focus-visible:bg-secondary/40 focus-visible:outline-none' : ''}`}
                                    >
                                        <td
                                            className={`sticky left-0 z-10 ${cellPad} py-3 text-center ${
                                                isSelected
                                                    ? 'bg-secondary/60'
                                                    : 'bg-card group-hover:bg-secondary/30'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() =>
                                                    toggleRowSelect(row.id)
                                                }
                                                aria-label={`Select ${row.name ?? 'row'}`}
                                                className="h-4 w-4 cursor-pointer rounded-[4px] accent-primary"
                                            />
                                        </td>
                                        {showRowNumber && (
                                            <td className="px-2 py-3 text-center text-[11px] font-medium text-muted-foreground tabular">
                                                {from + index}
                                            </td>
                                        )}

                                        {columns.map((col) => {
                                            const extra = cellClass(
                                                col.className,
                                            );
                                            const centered =
                                                extra.includes('text-center');

                                            return (
                                                <td
                                                    key={col.key}
                                                    className={`${cellPad} py-3 text-[12.5px] text-foreground ${
                                                        centered
                                                            ? 'text-center'
                                                            : 'text-left'
                                                    } ${extra}`}
                                                >
                                                    {renderCellValue(col, row)}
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
                                        columns.length + (showRowNumber ? 2 : 1)
                                    }
                                >
                                    <EmptyState
                                        title="No records yet"
                                        description="Adjust your search or filters, or add a new record to get started."
                                    />
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <div className="md:hidden">
                {data.length > 0 ? (
                    <div className="flex flex-col gap-2.5 p-3">
                        {data.map((row, index) => {
                            const isSelected = selectedRows.includes(row.id);
                            const identity = identityColumn
                                ? String(row[identityColumn.key] ?? '—')
                                : String(row.name ?? `Record ${from + index}`);
                            const sub = identityColumn?.subKey
                                ? row[identityColumn.subKey]
                                : null;
                            const badge = identityColumn?.badgeKey
                                ? row[identityColumn.badgeKey]
                                : null;

                            return (
                                <div
                                    key={row.id}
                                    onClick={
                                        rowClickable
                                            ? (event) =>
                                                  handleRowClick(row, event)
                                            : undefined
                                    }
                                    onKeyDown={
                                        rowClickable
                                            ? (event) =>
                                                  handleRowKeyDown(row, event)
                                            : undefined
                                    }
                                    tabIndex={rowClickable ? 0 : undefined}
                                    aria-label={
                                        rowClickable
                                            ? `Open ${identity}`
                                            : undefined
                                    }
                                    className={`rounded-[14px] border p-3.5 transition-colors ${
                                        isSelected
                                            ? 'border-primary/30 bg-secondary/50'
                                            : 'border-border bg-card'
                                    } ${rowClickable ? 'cursor-pointer focus-visible:border-primary/40 focus-visible:outline-none' : ''}`}
                                >
                                    <div className="flex items-start gap-2.5">
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() =>
                                                toggleRowSelect(row.id)
                                            }
                                            aria-label={`Select ${identity}`}
                                            className="mt-1 h-4 w-4 cursor-pointer rounded-[4px] accent-primary"
                                        />
                                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                            {identityColumn &&
                                                (identityColumn.imageKey ? (
                                                    <SmartImage
                                                        src={
                                                            row[
                                                                identityColumn
                                                                    .imageKey
                                                            ]
                                                                ? toStorageUrl(
                                                                      String(
                                                                          row[
                                                                              identityColumn
                                                                                  .imageKey
                                                                          ],
                                                                      ),
                                                                  )
                                                                : null
                                                        }
                                                        alt={identity}
                                                        fallback={identity}
                                                        fit="contain"
                                                        className="h-8 w-8 shrink-0 rounded-[9px] border border-border bg-secondary text-[15px] font-bold text-primary"
                                                        imgClassName="p-0.5"
                                                    />
                                                ) : (
                                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-secondary text-[11px] font-bold text-primary">
                                                        {initialsOf(identity)}
                                                    </span>
                                                ))}
                                            <div className="min-w-0">
                                                <p className="truncate text-[13px] font-semibold text-foreground">
                                                    {identity}
                                                </p>
                                                {sub && (
                                                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                                                        {sub}
                                                    </p>
                                                )}
                                                {badge && (
                                                    <StatusPill
                                                        status={String(
                                                            badge,
                                                        ).replace(/_/g, ' ')}
                                                        tone={
                                                            identityColumn
                                                                ?.badgeTones?.[
                                                                String(
                                                                    badge,
                                                                ).toLowerCase()
                                                            ]
                                                        }
                                                        className="mt-0.5 h-[17px] gap-1 px-1.5 text-[9px] tracking-[0.06em] uppercase"
                                                    />
                                                )}
                                            </div>
                                        </div>
                                        <div className="-mt-1 -mr-1 shrink-0">
                                            {renderActionButtons(row)}
                                        </div>
                                    </div>

                                    <div className="mt-3 space-y-1.5">
                                        {mobileFields.map((col) => {
                                            const raw = row[col.key];
                                            let display: React.ReactNode =
                                                raw === null ||
                                                raw === undefined ||
                                                raw === '' ? (
                                                    '—'
                                                ) : col.subKey &&
                                                  row[col.subKey] ? (
                                                    <span className="inline-flex flex-col items-end">
                                                        <span>{raw}</span>
                                                        <span className="font-mono text-[10px] text-muted-foreground">
                                                            {row[col.subKey]}
                                                        </span>
                                                    </span>
                                                ) : (
                                                    raw
                                                );

                                            if (
                                                col.type === 'status' ||
                                                col.type === 'boolean'
                                            ) {
                                                const label = statusText(raw);
                                                display =
                                                    label === '—' ? (
                                                        <span className="text-muted-foreground/60 italic">
                                                            —
                                                        </span>
                                                    ) : (
                                                        <StatusPill
                                                            status={label}
                                                            tone={
                                                                col
                                                                    .badgeTones?.[
                                                                    label.toLowerCase()
                                                                ]
                                                            }
                                                        />
                                                    );
                                            } else if (col.type === 'flag') {
                                                const active = !!raw;
                                                display = (
                                                    <StatusPill
                                                        status={
                                                            active
                                                                ? (col.trueLabel ??
                                                                  'Yes')
                                                                : (col.falseLabel ??
                                                                  'No')
                                                        }
                                                        tone={
                                                            active
                                                                ? 'success'
                                                                : (col.falseTone ??
                                                                  'neutral')
                                                        }
                                                    />
                                                );
                                            } else if (col.type === 'badge') {
                                                display =
                                                    raw === null ||
                                                    raw === undefined ||
                                                    raw === '' ? (
                                                        <span className="text-muted-foreground/60 italic">
                                                            —
                                                        </span>
                                                    ) : (
                                                        <StatusPill
                                                            status={String(
                                                                raw,
                                                            ).replace(
                                                                /_/g,
                                                                ' ',
                                                            )}
                                                            tone={
                                                                col
                                                                    .badgeTones?.[
                                                                    String(
                                                                        raw,
                                                                    ).toLowerCase()
                                                                ]
                                                            }
                                                        />
                                                    );
                                            } else if (
                                                col.type === 'flags' &&
                                                Array.isArray(col.flags)
                                            ) {
                                                display = (
                                                    <span className="inline-flex flex-wrap justify-end gap-1">
                                                        {col.flags.map(
                                                            (flag) => {
                                                                const active =
                                                                    !!row[
                                                                        flag.key
                                                                    ];

                                                                return (
                                                                    <StatusPill
                                                                        key={
                                                                            flag.key
                                                                        }
                                                                        status={
                                                                            active
                                                                                ? flag.label
                                                                                : (flag.offLabel ??
                                                                                  flag.label)
                                                                        }
                                                                        tone={
                                                                            active
                                                                                ? (flag.tone ??
                                                                                  'success')
                                                                                : 'neutral'
                                                                        }
                                                                        className="h-[19px] px-2 text-[9.5px]"
                                                                    />
                                                                );
                                                            },
                                                        )}
                                                    </span>
                                                );
                                            } else if (col.type === 'date') {
                                                display =
                                                    formatDisplayDate(raw);
                                            } else if (
                                                col.type === 'currency'
                                            ) {
                                                display = `KSh ${Number(raw ?? 0).toFixed(2)}`;
                                            } else if (
                                                col.type === 'multi-values' &&
                                                Array.isArray(raw)
                                            ) {
                                                display = raw
                                                    .map(
                                                        (item: any) =>
                                                            item.label ||
                                                            item.name,
                                                    )
                                                    .join(', ');
                                            }

                                            return (
                                                <div
                                                    key={col.key}
                                                    className="flex items-start justify-between gap-3 text-[11.5px]"
                                                >
                                                    <span className="shrink-0 text-[9.5px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                                                        {col.label}
                                                    </span>
                                                    <span className="min-w-0 text-right break-all text-foreground">
                                                        {display}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <EmptyState
                        title="No records yet"
                        description="Adjust your search or filters, or add a new record to get started."
                    />
                )}
            </div>

            {selectedRows.length > 0 && (
                <BulkBar
                    count={selectedRows.length}
                    onClear={() => setSelectedRows([])}
                >
                    {onBulkExportPDF && (
                        <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-[12px] text-foreground hover:bg-card"
                            onClick={handleBulkExportPDFClick}
                        >
                            <FileDown size={14} />
                            Export
                        </Button>
                    )}
                    {onBulkExportExcel && (
                        <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-[12px] text-foreground hover:bg-card"
                            onClick={handleBulkExportExcelClick}
                        >
                            <FileSpreadsheet size={14} />
                            Excel
                        </Button>
                    )}
                    {onBulkDelete && (
                        <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-[12px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={handleBulkDeleteClick}
                        >
                            <Trash2 size={14} />
                            Delete
                        </Button>
                    )}
                </BulkBar>
            )}

            {footer && <div className="border-t border-border">{footer}</div>}
        </div>
    );
};

export default CustomTable;
