/* eslint-disable @typescript-eslint/no-explicit-any */
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SmartImage } from '@/components/ui/smart-image';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { hasPermission } from '@/utilis/authorization';
import { usePage } from '@inertiajs/react';
import {
    CalendarDays,
    CheckCircle2,
    Download,
    Info,
    Mail,
    MapPin,
    Pencil,
    Phone,
    Store as StoreIcon,
    X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import InputError from './input-error';
import { Checkbox } from './ui/checkbox';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './ui/select';

interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
}

export interface AddButtonProps {
    id: string;
    label: string;
    className?: string;
    icon?: any;
    type?: 'button' | 'submit' | 'reset' | (string & {});
    variant?:
        | 'default'
        | 'outline'
        | 'ghost'
        | 'link'
        | 'destructive'
        | (string & {});
    permission?: string;
}

export interface FieldProps {
    id: string;
    key: string;
    name: string;
    label: string;
    type:
        | 'text'
        | 'number'
        | 'email'
        | 'password'
        | 'textarea'
        | 'file'
        | 'single-select'
        | 'multi-select'
        | 'checkbox'
        | 'switch'
        | 'hidden'
        | 'grouped-checkboxes'
        | 'checkbox-map'
        | (string & {});
    placeholder?: string;
    hint?: string;
    autocomplete?: string;
    tabIndex?: number;
    autoFocus?: boolean;
    rows?: number;
    accept?: string;
    step?: number | string;
    min?: number | string;
    className?: string;
    optionsSource?: string;
    colSpan?: number;
    readOnly?: boolean;
    options?: Array<
        { id: string; name: string } | { value: string; label: string }
    >;
    onLabel?: string;
    offLabel?: string;
    viewOnly?: boolean;
    visibleWhen?: (values: Record<string, any>) => boolean;
    resetOnChange?: Record<string, Record<string, any>>;
    resetNotice?: string;
}

export interface ButtonProps {
    key: string;
    type?: 'button' | 'submit' | 'reset' | (string & {});
    label: string;
    variant?:
        | 'default'
        | 'outline'
        | 'ghost'
        | 'link'
        | 'destructive'
        | (string & {});
    className?: string;
}

export interface ExtraData {
    [module: string]: Array<{ id: number; name: string }>;
}

interface SimpleModalFormProps {
    title: string;
    description?: string;
    fields: FieldProps[];
    buttons: ButtonProps[];
    data: Record<string, any>;
    setData: (name: string, value: any) => void;
    processing?: boolean;
    handleSubmit: (e: React.FormEvent) => void;
    errors?: Record<string, any>;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    mode?: 'create' | 'view' | 'edit';
    mainImagePreview?: string | null;
    extraData?: ExtraData;
    addButton?: AddButtonProps | null;
    layout?: 'default' | 'split';
    identityIcon?: React.ElementType;
    identityCaption?: string;
    identityMeta?: string;
    identityImage?: string | null;
    viewRecord?: Record<string, any> | null;
    onEdit?: () => void;
    onExport?: () => void;
    viewActions?: React.ReactNode;
    entityLabel?: string;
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

const colSpanClass: Record<number, string> = {
    1: 'sm:col-span-1',
    2: 'sm:col-span-2',
    3: 'sm:col-span-3',
};

const fieldValue = (
    field: FieldProps,
    record: Record<string, any>,
    data: Record<string, any>,
    optionsMap: Record<string, { label: string; value: string }[]>,
) => {
    const raw = record[field.name] ?? data[field.name];

    if (field.type === 'single-select') {
        const source = field.options?.length
            ? field.options
            : (optionsMap[field.optionsSource as string] ?? []);
        const match = (source as any[]).find(
            (option: any) =>
                String(option.id ?? option.value) === String(raw ?? ''),
        );
        return match?.name ?? match?.label ?? (raw || '—');
    }

    if (field.type === 'checkbox' || field.type === 'switch') {
        return raw
            ? (field.onLabel ?? 'Active')
            : (field.offLabel ?? 'Inactive');
    }

    if (field.type === 'textarea') {
        return raw || '—';
    }

    return raw || raw === 0 ? raw : '—';
};

const fieldIcon = (field: FieldProps) => {
    const key = `${field.key} ${field.name} ${field.label}`.toLowerCase();
    if (key.includes('phone') || key.includes('contact')) return Phone;
    if (key.includes('email')) return Mail;
    if (
        key.includes('address') ||
        key.includes('location') ||
        key.includes('town') ||
        key.includes('city')
    )
        return MapPin;
    if (key.includes('type')) return StoreIcon;
    return Info;
};

const initialsOf = (name: string) =>
    name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('') || 'ST';

const formatDate = (value: unknown) => {
    if (!value) return '—';
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(date);
};

const labelClass =
    'text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const SimpleModalForm: React.FC<SimpleModalFormProps> = ({
    addButton,
    title,
    description,
    fields,
    buttons,
    data,
    setData,
    processing = false,
    handleSubmit,
    errors = {},
    open,
    onOpenChange,
    mode = 'create',
    mainImagePreview,
    extraData,
    layout = 'default',
    identityIcon,
    identityCaption,
    identityMeta,
    identityImage,
    viewRecord,
    onEdit,
    onExport,
    viewActions,
    entityLabel = 'Record',
}) => {
    const { auth } = usePage<AuthPageProps>().props;
    const permissions: string[] = auth.permissions || [];

    // Tracks which optional email fields the user has left, so we only
    // flag an invalid address after they've actually interacted with it.
    const [emailTouched, setEmailTouched] = useState<Record<string, boolean>>(
        {},
    );
    const [resetNotice, setResetNotice] = useState<string | null>(null);

    useEffect(() => {
        if (!open) {
            setEmailTouched({});
            setResetNotice(null);
        }
    }, [open]);

    const requiredPermission = addButton?.permission;
    const canAdd =
        addButton &&
        (!requiredPermission ||
            hasPermission(permissions, [requiredPermission]));

    const optionsMap = useMemo(() => {
        const map: Record<
            string,
            { label: string; value: string; key: string }[]
        > = {};
        if (extraData) {
            Object.keys(extraData).forEach((key) => {
                map[key] = (extraData[key] ?? []).map((item) => ({
                    label: item.name,
                    value: String(item.id),
                    key: String(item.id),
                }));
            });
        }
        return map;
    }, [extraData]);

    const record = viewRecord ?? data;
    const nameField = fields.find((field) => field.name === 'name');
    const recordName = String(
        record[nameField?.name ?? 'name'] ??
            data[nameField?.name ?? 'name'] ??
            title,
    );
    const recordCode = identityMeta || record.code || data.code;
    const recordActive =
        typeof record.is_active === 'boolean'
            ? record.is_active
            : typeof data.is_active === 'boolean'
              ? data.is_active
              : undefined;
    const IdentityIcon = identityIcon ?? StoreIcon;
    const isView = mode === 'view';

    const handleSingleFileChange = (
        field: FieldProps,
        e: React.ChangeEvent<HTMLInputElement>,
    ) => {
        setData(field.name, e.target.files ? e.target.files[0] : null);
    };

    const renderField = (field: FieldProps) => {
        const hidePassword = field.type === 'password' && mode !== 'create';
        if (hidePassword) return null;
        if (field.type === 'hidden') return null;
        if (field.viewOnly) return null;

        const isDisabled = processing || mode === 'view';
        const colClass = colSpanClass[field.colSpan ?? 1] ?? colSpanClass[1];

        const emailValue =
            field.type === 'email' ? String(data[field.name] ?? '') : '';
        const emailInvalid =
            field.type === 'email' &&
            !!emailTouched[field.name] &&
            emailValue.trim() !== '' &&
            !EMAIL_PATTERN.test(emailValue);

        const optionsToRender =
            field.options && field.options.length > 0
                ? field.options.map((o: any) => ({
                      value: o.id ?? o.value,
                      key: o.id ?? o.value,
                      label: o.name ?? o.label,
                  }))
                : (optionsMap[field.optionsSource as string] ?? []);

        if (field.type === 'switch') {
            return (
                <div key={field.key} className={colClass}>
                    <div className="flex items-center justify-between gap-4 rounded-[12px] border border-border bg-card px-4 py-3">
                        <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-foreground">
                                {field.label}
                            </p>
                            {(field.hint || field.placeholder) && (
                                <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                    {field.hint || field.placeholder}
                                </p>
                            )}
                        </div>
                        <Switch
                            id={field.id}
                            name={field.name}
                            checked={!!data[field.name]}
                            onCheckedChange={(checked) =>
                                setData(field.name, checked)
                            }
                            disabled={isDisabled}
                        />
                    </div>
                    <InputError message={errors?.[field.name]} />
                </div>
            );
        }

        const inlineToggle = field.type === 'checkbox';

        return (
            <div key={field.key} className={`grid gap-1.5 ${colClass}`}>
                {!inlineToggle && (
                    <Label htmlFor={field.id} className={labelClass}>
                        {field.label}
                    </Label>
                )}

                {field.type === 'textarea' ? (
                    <Textarea
                        id={field.id}
                        name={field.name}
                        placeholder={field.placeholder}
                        rows={field.rows ?? 3}
                        autoComplete={field.autocomplete}
                        tabIndex={field.tabIndex}
                        onChange={(e) => setData(field.name, e.target.value)}
                        value={data[field.name] ?? ''}
                        disabled={isDisabled}
                        readOnly={field.readOnly}
                        className={`min-h-[84px] text-[13px] ${
                            field.readOnly ? 'bg-muted/50' : ''
                        }`}
                    />
                ) : field.type === 'checkbox' ? (
                    <label
                        htmlFor={field.id}
                        className={`flex items-start gap-3 rounded-[12px] border border-border bg-card px-4 py-3 ${
                            isDisabled
                                ? 'opacity-70'
                                : 'cursor-pointer hover:bg-secondary/40'
                        }`}
                    >
                        <Checkbox
                            id={field.id}
                            name={field.name}
                            checked={!!data[field.name]}
                            onCheckedChange={(checked) =>
                                setData(field.name, checked)
                            }
                            disabled={isDisabled}
                            className="mt-0.5"
                        />
                        <span className="grid gap-0.5">
                            <span className="text-[13px] font-semibold text-foreground">
                                {field.label}
                            </span>
                            {field.placeholder && (
                                <span className="text-[11.5px] leading-snug text-muted-foreground">
                                    {field.placeholder}
                                </span>
                            )}
                        </span>
                    </label>
                ) : field.type === 'single-select' ? (
                    <Select
                        disabled={isDisabled || field.readOnly}
                        value={String(data[field.name]) || ''}
                        onValueChange={(v) => {
                            const nextValue = String(v);
                            setData(field.name, nextValue);

                            const patch = field.resetOnChange?.[nextValue];
                            if (patch) {
                                Object.entries(patch).forEach(([key, value]) =>
                                    setData(key, value),
                                );
                                setResetNotice(field.resetNotice ?? null);
                            }
                        }}
                    >
                        <SelectTrigger className="h-[38px] w-full text-[13px]">
                            <SelectValue
                                placeholder={`Select ${field.label.replace(/\s*\*$/, '')}`}
                            />
                        </SelectTrigger>
                        <SelectContent>
                            {optionsToRender.map((option) => (
                                <SelectItem
                                    value={option.value}
                                    key={option.key}
                                >
                                    {option.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                ) : field.type === 'file' ? (
                    <div className="space-y-2">
                        {(mainImagePreview ||
                            data[field.name] instanceof File) && (
                            <div className="flex items-center gap-3 rounded-[12px] border border-border bg-secondary/40 p-2">
                                <SmartImage
                                    src={
                                        data[field.name] instanceof File
                                            ? URL.createObjectURL(
                                                  data[field.name],
                                              )
                                            : toStorageUrl(mainImagePreview)
                                    }
                                    alt={field.label}
                                    fit="contain"
                                    className="h-16 w-16 rounded-[10px] border border-border"
                                />
                                <p className="text-[12px] text-muted-foreground">
                                    Current / new image
                                </p>
                            </div>
                        )}

                        {mode !== 'view' && (
                            <Input
                                key={open ? 'open' : 'closed'}
                                id={field.id}
                                name={field.name}
                                type="file"
                                accept={field.accept}
                                tabIndex={field.tabIndex}
                                onChange={(e) =>
                                    handleSingleFileChange(
                                        field,
                                        e as React.ChangeEvent<HTMLInputElement>,
                                    )
                                }
                                disabled={processing}
                                className="h-[38px] text-[12px] file:text-[12px]"
                            />
                        )}
                    </div>
                ) : field.type === 'grouped-checkboxes' ? (
                    <div className="space-y-4">
                        {extraData &&
                            Object.entries(extraData).map(([module, perms]) => (
                                <div
                                    key={module}
                                    className="overflow-hidden rounded-[12px] border border-border"
                                >
                                    <div className="flex items-center justify-between border-b border-border bg-secondary/40 px-3 py-2">
                                        <h4 className="text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                                            {module}
                                        </h4>
                                        <span className="text-[10.5px] font-medium text-muted-foreground tabular">
                                            {(perms as any[]).length}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-1 gap-1 p-2 sm:grid-cols-2 lg:grid-cols-3">
                                        {(perms as any[]).map((permission) => (
                                            <label
                                                key={permission.name}
                                                className="flex items-center gap-2 rounded-[8px] px-2 py-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-secondary/50"
                                            >
                                                <input
                                                    type="checkbox"
                                                    name={field.name}
                                                    disabled={isDisabled}
                                                    value={permission.name}
                                                    checked={data.permissions?.includes(
                                                        permission.name,
                                                    )}
                                                    onChange={(e) => {
                                                        const value =
                                                            permission.name;
                                                        const current =
                                                            data.permissions ||
                                                            [];

                                                        if (e.target.checked) {
                                                            setData(
                                                                'permissions',
                                                                [
                                                                    ...current,
                                                                    value,
                                                                ],
                                                            );
                                                        } else {
                                                            setData(
                                                                'permissions',
                                                                current.filter(
                                                                    (
                                                                        p: string,
                                                                    ) =>
                                                                        p !==
                                                                        value,
                                                                ),
                                                            );
                                                        }
                                                    }}
                                                    className="h-4 w-4 rounded accent-primary"
                                                />
                                                <span className="truncate">
                                                    {permission.label}
                                                </span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            ))}
                    </div>
                ) : field.type === 'checkbox-map' ? (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {optionsToRender.map((option) => (
                            <label
                                key={option.key}
                                className="flex cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-card px-3 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:bg-secondary/40"
                            >
                                <Checkbox
                                    checked={!!data[field.name]?.[option.value]}
                                    onCheckedChange={(checked) =>
                                        setData(field.name, {
                                            ...(data[field.name] || {}),
                                            [option.value]: !!checked,
                                        })
                                    }
                                    disabled={isDisabled}
                                />
                                <span className="truncate">{option.label}</span>
                            </label>
                        ))}
                    </div>
                ) : (
                    <Input
                        id={field.id}
                        name={field.name}
                        type={field.type as any}
                        placeholder={field.placeholder}
                        step={field.step}
                        min={field.min}
                        autoComplete={field.autocomplete}
                        tabIndex={field.tabIndex}
                        autoFocus={field.autoFocus}
                        onChange={(e) => setData(field.name, e.target.value)}
                        onBlur={
                            field.type === 'email'
                                ? () =>
                                      setEmailTouched((prev) => ({
                                          ...prev,
                                          [field.name]: true,
                                      }))
                                : undefined
                        }
                        value={data[field.name] ?? ''}
                        disabled={isDisabled}
                        readOnly={field.readOnly}
                        aria-invalid={!!errors?.[field.name] || emailInvalid}
                        className={`h-[38px] text-[13px] ${
                            field.readOnly ? 'bg-muted/50' : ''
                        }`}
                    />
                )}

                {field.hint && field.type !== 'switch' && (
                    <p className="text-[11.5px] leading-snug text-muted-foreground">
                        {field.hint}
                    </p>
                )}
                {emailInvalid && !errors?.[field.name] && (
                    <p className="text-[11.5px] leading-snug font-medium text-destructive">
                        Enter a valid email address, e.g. name@company.com.
                    </p>
                )}
                <InputError message={errors?.[field.name]} />
            </div>
        );
    };

    const renderViewProfile = () => {
        const detailFields = fields.filter(
            (field) =>
                field.type !== 'hidden' &&
                field.type !== 'password' &&
                field.type !== 'file' &&
                field.type !== 'grouped-checkboxes' &&
                field.type !== 'checkbox-map' &&
                !(
                    recordActive !== undefined &&
                    (field.name === 'is_active' || field.name === 'active')
                ),
        );

        return (
            <>
                <div className="relative bg-[#eef7f2] px-6 py-6 dark:bg-secondary/40">
                    <div className="flex items-start gap-4">
                        {identityImage ? (
                            <SmartImage
                                src={toStorageUrl(identityImage)}
                                alt={recordName}
                                fallback={recordName}
                                fit="contain"
                                className="h-14 w-14 shrink-0 rounded-[14px] border border-border bg-card text-[20px] font-bold text-primary"
                                imgClassName="p-1"
                            />
                        ) : (
                            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] bg-primary text-[18px] font-bold text-primary-foreground">
                                {initialsOf(recordName)}
                            </span>
                        )}
                        <div className="min-w-0 pt-0.5">
                            <p className={labelClass}>{entityLabel} profile</p>
                            <DialogTitle className="mt-1 truncate text-[21px] leading-tight font-semibold tracking-tight">
                                {recordName}
                            </DialogTitle>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                {recordCode && (
                                    <span className="rounded-[7px] bg-card px-2 py-1 font-mono text-[10.5px] tracking-[0.02em] text-muted-foreground dark:bg-muted">
                                        {recordCode}
                                    </span>
                                )}
                                {recordActive !== undefined && (
                                    <span
                                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
                                            recordActive
                                                ? 'bg-primary/10 text-primary'
                                                : 'bg-muted text-muted-foreground'
                                        }`}
                                    >
                                        <span
                                            className={`h-1.5 w-1.5 rounded-full ${
                                                recordActive
                                                    ? 'bg-primary'
                                                    : 'bg-muted-foreground/60'
                                            }`}
                                        />
                                        {recordActive ? 'Active' : 'Inactive'}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <DialogDescription className="sr-only">
                        {description || recordName}
                    </DialogDescription>
                    <DialogClose asChild>
                        <button
                            type="button"
                            aria-label="Close"
                            className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        >
                            <X size={15} />
                        </button>
                    </DialogClose>
                </div>

                <div className="grid gap-x-6 gap-y-5 px-6 py-6 sm:grid-cols-2">
                    {detailFields.map((field) => {
                        const Icon = fieldIcon(field);
                        return (
                            <div
                                key={field.key}
                                className="flex items-start gap-3"
                            >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-secondary text-primary">
                                    <Icon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                    <p className={labelClass}>
                                        {field.label.replace(/\s*\*$/, '')}
                                    </p>
                                    <p className="mt-1 text-[13px] leading-snug break-words text-foreground">
                                        {fieldValue(
                                            field,
                                            record,
                                            data,
                                            optionsMap,
                                        )}
                                    </p>
                                </div>
                            </div>
                        );
                    })}

                    {record.created_at && (
                        <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-secondary text-primary">
                                <CalendarDays className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                                <p className={labelClass}>Added</p>
                                <p className="mt-1 text-[13px] leading-snug text-foreground">
                                    {formatDate(record.created_at)}
                                </p>
                            </div>
                        </div>
                    )}
                </div>

                {recordActive !== undefined && (
                    <div className="px-6 pb-6">
                        <div className="flex items-start gap-3 rounded-[12px] bg-[#eef7f2] px-4 py-3.5 dark:bg-secondary/40">
                            <CheckCircle2
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                    recordActive
                                        ? 'text-primary'
                                        : 'text-muted-foreground'
                                }`}
                            />
                            <div>
                                <p className="text-[12.5px] font-semibold text-foreground">
                                    {entityLabel} status
                                </p>
                                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                                    {recordActive
                                        ? `Active ${entityLabel.toLowerCase()}s are available throughout the workspace.`
                                        : `Inactive ${entityLabel.toLowerCase()}s stay on record but are hidden from day-to-day work.`}
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                <DialogFooter className="mt-0 flex-row items-center justify-between gap-2 border-t border-border px-6 py-4 sm:justify-between">
                    <div>
                        {onExport && (
                            <Button
                                type="button"
                                variant="ghost"
                                className="h-9 px-3 text-[12.5px]"
                                onClick={onExport}
                            >
                                <Download size={15} />
                                Export
                            </Button>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {viewActions}
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                className="h-9 px-4 text-[12.5px]"
                            >
                                Close
                            </Button>
                        </DialogClose>
                        {onEdit && (
                            <Button
                                type="button"
                                className="h-9 px-4 text-[12.5px] font-semibold"
                                onClick={onEdit}
                            >
                                <Pencil size={14} />
                                Edit {entityLabel.toLowerCase()}
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </>
        );
    };

    const renderForm = () => (
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
            <div className="max-h-[46vh] space-y-4 overflow-y-auto px-6 py-5 sm:max-h-[54vh]">
                {resetNotice && (
                    <div className="flex items-start gap-2 rounded-[10px] border border-primary/20 bg-primary/5 px-3 py-2 text-[11.5px] leading-snug text-foreground">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        <span>{resetNotice}</span>
                    </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                    {(fields ?? [])
                        .filter(
                            (field) =>
                                !field.visibleWhen || field.visibleWhen(data),
                        )
                        .map(renderField)}
                </div>
            </div>

            <DialogFooter className="mt-0 flex-col-reverse gap-2 border-t border-border bg-card px-6 py-3 sm:flex-row sm:justify-end sm:py-4">
                {buttons.map((btn) => {
                    if (btn.key === 'cancel') {
                        return (
                            <DialogClose asChild key={btn.key}>
                                <Button
                                    type={btn.type as any}
                                    variant={btn.variant as any}
                                    className="h-9 rounded-[10px] px-4 text-[12.5px] sm:h-10"
                                    disabled={processing}
                                >
                                    {btn.label}
                                </Button>
                            </DialogClose>
                        );
                    }
                    if (mode !== 'view') {
                        return (
                            <Button
                                key={btn.key}
                                type={btn.type as any}
                                variant={btn.variant as any}
                                className={`h-9 rounded-[10px] px-5 text-[12.5px] font-semibold sm:h-10 ${btn.className ?? ''}`}
                                disabled={processing}
                            >
                                {btn.label}
                            </Button>
                        );
                    }
                    return null;
                })}
            </DialogFooter>
        </form>
    );

    const splitLayout = layout === 'split' && !isView;

    return (
        <Dialog open={open} onOpenChange={onOpenChange} modal>
            {canAdd && addButton && (
                <DialogTrigger asChild>
                    <Button
                        type={addButton.type as any}
                        className={addButton.className}
                        variant={addButton.variant as any}
                    >
                        {addButton.icon &&
                            React.createElement(addButton.icon, {
                                className: 'me-2 h-4 w-4',
                            })}
                        {addButton.label}
                    </Button>
                </DialogTrigger>
            )}

            <DialogContent
                showCloseButton={false}
                className={
                    isView
                        ? 'max-h-[calc(100dvh-1.5rem)] gap-0 overflow-y-auto p-0 sm:max-w-[620px]'
                        : splitLayout
                          ? 'max-h-[calc(100dvh-1.5rem)] gap-0 overflow-hidden p-0 sm:max-w-[680px]'
                          : 'gap-0 overflow-hidden p-0 sm:max-w-[560px]'
                }
            >
                {isView ? (
                    renderViewProfile()
                ) : splitLayout ? (
                    <div className="grid min-h-0 overflow-y-auto sm:grid-cols-[220px_minmax(0,1fr)] sm:overflow-hidden">
                        <aside className="relative flex items-center gap-3 bg-[#eef7f2] px-5 py-4 sm:flex-col sm:items-start sm:gap-0 sm:px-6 sm:py-7 dark:bg-secondary/40">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-primary text-primary-foreground sm:h-12 sm:w-12 sm:rounded-[14px]">
                                <IdentityIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                            </span>
                            <div className="min-w-0 flex-1 sm:mt-5 sm:w-full sm:flex-none">
                                <p className={`${labelClass} hidden sm:block`}>
                                    {entityLabel} directory
                                </p>
                                <p className="truncate text-[17px] leading-tight font-semibold tracking-tight sm:mt-1.5 sm:text-[19px]">
                                    {recordName}
                                </p>
                                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                    {recordCode ? (
                                        <span className="rounded-[7px] bg-card px-2 py-0.5 font-mono text-[10px] tracking-[0.02em] text-muted-foreground dark:bg-muted">
                                            {recordCode}
                                        </span>
                                    ) : (
                                        <span className="rounded-[7px] bg-card px-2 py-0.5 font-mono text-[10px] tracking-[0.02em] text-muted-foreground dark:bg-muted">
                                            {mode === 'create'
                                                ? 'Code · auto'
                                                : 'No code'}
                                        </span>
                                    )}
                                    {recordActive !== undefined && (
                                        <span
                                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                                recordActive
                                                    ? 'bg-primary/10 text-primary'
                                                    : 'bg-muted text-muted-foreground'
                                            }`}
                                        >
                                            <span
                                                className={`h-1.5 w-1.5 rounded-full ${
                                                    recordActive
                                                        ? 'bg-primary'
                                                        : 'bg-muted-foreground/60'
                                                }`}
                                            />
                                            {recordActive
                                                ? 'Active'
                                                : 'Inactive'}
                                        </span>
                                    )}
                                </div>
                                <DialogDescription className="mt-3 hidden text-[11px] leading-relaxed text-muted-foreground sm:block">
                                    {identityCaption ||
                                        description ||
                                        'This record will appear across your workspace.'}
                                </DialogDescription>
                            </div>
                        </aside>

                        <div className="flex min-h-0 flex-col">
                            <div className="relative px-6 pt-5 pb-4">
                                <DialogTitle className="text-[19px] leading-tight font-semibold tracking-tight">
                                    {title}
                                </DialogTitle>
                                {description && (
                                    <DialogDescription className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                                        {description}
                                    </DialogDescription>
                                )}
                                <DialogClose asChild>
                                    <button
                                        type="button"
                                        aria-label="Close"
                                        className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                                    >
                                        <X size={15} />
                                    </button>
                                </DialogClose>
                            </div>
                            {renderForm()}
                        </div>
                    </div>
                ) : (
                    <>
                        <DialogHeader className="relative space-y-1 border-b border-border px-6 pt-5 pb-4 text-left">
                            <DialogTitle className="text-[19px] leading-tight font-semibold tracking-tight">
                                {title}
                            </DialogTitle>
                            {description && (
                                <DialogDescription className="text-[12px] leading-relaxed">
                                    {description}
                                </DialogDescription>
                            )}
                            <DialogClose asChild>
                                <button
                                    type="button"
                                    aria-label="Close"
                                    className="absolute top-3 right-4 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                                >
                                    <X size={15} />
                                </button>
                            </DialogClose>
                        </DialogHeader>
                        {renderForm()}
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
};

export default SimpleModalForm;
