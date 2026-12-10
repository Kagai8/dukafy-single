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
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SmartImage } from '@/components/ui/smart-image';
import { Textarea } from '@/components/ui/textarea';
import { hasPermission } from '@/utilis/authorization';
import { usePage } from '@inertiajs/react';
import React, { useMemo } from 'react';
import InputError from './input-error';
import { Checkbox } from './ui/checkbox';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './ui/select';
import TagInput from './ui/tag-input';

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
        | 'multi-file'
        | 'single-select'
        | 'searchable-select'
        | 'multi-select'
        | 'checkbox'
        | 'tag-input'
        | 'hidden'
        | 'date'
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
    disabled?:
        | boolean
        | ((
              mode: 'create' | 'view' | 'edit',
              currentUserContext?: UserContext | null,
              data?: Record<string, any>,
          ) => boolean);
}

export interface FieldGroup {
    header: string;
    fields: FieldProps[];
    columns: number;
}

interface UserContext {
    branch_id: number | null;
    is_global_user: boolean;
    id?: number;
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
    [key: string]: Array<{ id: number; name: string }> | Record<string, any>;
}

export interface AddButtonProps {
    id: string;
    label: string;
    icon: React.ElementType;
    type: string;
    variant: string;
    className: string;
    permission: string;
}

interface CustomModalFormProps {
    title: string;
    description?: string;
    fields: FieldGroup[];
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
    multiImagePreviews?: string[];
    setMultiImagePreviews?: React.Dispatch<
        React.SetStateAction<string[] | undefined>
    >;
    extraData?: ExtraData;
    addButton?: AddButtonProps | null;
    children?: React.ReactNode;
    currentUserContext?: UserContext | null;
}

interface AuthPageProps {
    [key: string]: any;
    auth: {
        permissions: string[];
    };
    flash?: {
        success?: string;
        error?: string;
    };
}

const gridClass: Record<number, string> = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-3',
    4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
};

const colSpanClass: Record<number, string> = {
    1: 'sm:col-span-1',
    2: 'sm:col-span-2',
    3: 'sm:col-span-3',
    4: 'sm:col-span-4',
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

export const ComplexModalForm: React.FC<CustomModalFormProps> = ({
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
    multiImagePreviews,
    setMultiImagePreviews,
    extraData,
    children,
    currentUserContext,
}) => {
    const { auth } = usePage<AuthPageProps>().props;
    const permissions = auth.permissions || [];

    const optionsMap = useMemo(() => {
        const map: Record<
            string,
            { label: string; value: string; key: string }[]
        > = {};
        if (extraData) {
            Object.keys(extraData).forEach((key) => {
                const dataItem = extraData[key];

                if (Array.isArray(dataItem)) {
                    map[key] = dataItem.map((item) => ({
                        label: item.name,
                        value: String(item.id),
                        key: String(item.id),
                    }));
                }
            });
        }
        return map;
    }, [extraData]);

    const handleSingleFileChange = (
        field: FieldProps,
        e: React.ChangeEvent<HTMLInputElement>,
    ) => {
        setData(field.name, e.target.files ? e.target.files[0] : null);
        if (e.target.files && e.target.files[0]) {
            setData('main_image_cleared', false);
        }
    };

    const handleDeleteMultiImage = (pathToDelete: string) => {
        const newPathsToKeep = (data['existing_multi_images'] || []).filter(
            (path: string) => path !== pathToDelete,
        );

        setData('existing_multi_images', newPathsToKeep);
        setMultiImagePreviews?.((prev) =>
            (prev || []).filter((path) => path !== pathToDelete),
        );
    };

    const handleMultiFileChange = (
        field: FieldProps,
        e: React.ChangeEvent<HTMLInputElement>,
    ) => {
        if (e.target.files) {
            setData(field.name, Array.from(e.target.files));
        } else {
            setData(field.name, []);
        }
    };

    const renderField = (field: FieldProps) => {
        const hidePassword = field.type === 'password' && mode !== 'create';
        if (hidePassword) return null;
        if (field.type === 'hidden') return null;

        const defaultDisabled = processing || mode === 'view';

        const configDisabled =
            typeof field.disabled === 'function'
                ? field.disabled(mode, currentUserContext, data)
                : field.disabled;

        const isDisabled = defaultDisabled || configDisabled;
        const colClass = colSpanClass[field.colSpan ?? 1] ?? colSpanClass[1];

        return (
            <div key={field.key} className={`grid gap-2 ${colClass}`}>
                <Label
                    htmlFor={field.id}
                    className="text-[13px] font-medium text-foreground"
                >
                    {field.label}
                </Label>

                {field.type === 'textarea' ? (
                    <Textarea
                        id={field.id}
                        name={field.name}
                        placeholder={field.placeholder}
                        rows={field.rows ?? 3}
                        autoComplete={field.autocomplete}
                        tabIndex={field.tabIndex}
                        onChange={(e) => setData(field.name, e.target.value)}
                        value={data[field.name] || ''}
                        disabled={isDisabled}
                        className="min-h-[88px] rounded-lg border-border bg-card text-[13px] shadow-none focus-visible:ring-primary/30"
                    />
                ) : field.type === 'checkbox' ? (
                    <label
                        htmlFor={field.id}
                        className={`flex items-start gap-2.5 rounded-lg border border-border/70 px-3 py-2.5 ${
                            isDisabled
                                ? 'opacity-70'
                                : 'cursor-pointer hover:bg-muted/50'
                        }`}
                    >
                        <Checkbox
                            id={field.id}
                            name={field.name}
                            checked={!!data[field.name]}
                            onCheckedChange={(checked) =>
                                setData(field.name, !!checked)
                            }
                            disabled={isDisabled}
                            className="mt-0.5"
                        />
                        <span className="grid gap-0.5">
                            <span className="text-[13px] font-medium text-foreground">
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
                        disabled={isDisabled}
                        value={String(data[field.name]) || ''}
                        onValueChange={(v) => setData(field.name, v)}
                    >
                        <SelectTrigger className="h-11 w-full rounded-lg border-border bg-card text-[13px] shadow-none focus:ring-primary/30">
                            <SelectValue
                                placeholder={`Select ${field.label}`}
                            />
                        </SelectTrigger>
                        <SelectContent>
                            {(
                                optionsMap[field.optionsSource as string] ?? []
                            ).map((option) => (
                                <SelectItem
                                    value={option.value}
                                    key={option.key}
                                >
                                    {option.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                ) : field.type === 'searchable-select' ? (
                    <SearchableSelect
                        options={
                            optionsMap[field.optionsSource as string] ?? []
                        }
                        value={data[field.name]}
                        onChange={(val) => setData(field.name, val)}
                        placeholder={`Select ${field.label}`}
                        disabled={isDisabled}
                        className="h-11 rounded-lg border-border shadow-none"
                    />
                ) : field.type === 'file' ? (
                    <div className="space-y-2">
                        {(mainImagePreview ||
                            data[field.name] instanceof File) && (
                            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 p-2">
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
                                    className="h-16 w-16 rounded-md border border-border"
                                />
                                {mainImagePreview && mode !== 'view' && (
                                    <Button
                                        type="button"
                                        onClick={() =>
                                            setData('main_image_cleared', true)
                                        }
                                        variant="outline"
                                        size="sm"
                                        className="h-8 rounded-md border-destructive/30 text-[11.5px] text-destructive hover:bg-destructive/10"
                                    >
                                        Remove image
                                    </Button>
                                )}
                            </div>
                        )}
                        {mode !== 'view' && (
                            <Input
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
                                disabled={processing || configDisabled}
                                className="h-11 rounded-lg border-border bg-card text-[12px] shadow-none file:text-[12px]"
                            />
                        )}
                        <InputError message={errors?.['main_image_cleared']} />
                    </div>
                ) : field.type === 'multi-file' ? (
                    <div className="space-y-2">
                        {((multiImagePreviews &&
                            multiImagePreviews.length > 0) ||
                            (data[field.name] &&
                                data[field.name].length > 0)) && (
                            <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-muted/30 p-2">
                                {(multiImagePreviews || []).map(
                                    (src, index) => {
                                        const srcString =
                                            typeof src === 'string' ? src : '';
                                        const finalSrc =
                                            toStorageUrl(srcString);

                                        return (
                                            <div
                                                key={`old-img-${index}`}
                                                className="relative h-16 w-16"
                                            >
                                                <SmartImage
                                                    src={finalSrc}
                                                    alt={`Image ${index + 1}`}
                                                    fit="cover"
                                                    className="h-full w-full rounded-md border border-border"
                                                />
                                                {mode !== 'view' && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleDeleteMultiImage(
                                                                src,
                                                            )
                                                        }
                                                        className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[10px] text-white shadow-sm transition-colors hover:bg-destructive/90"
                                                        title="Remove image"
                                                    >
                                                        ✕
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    },
                                )}

                                {Array.isArray(data[field.name]) &&
                                    data[field.name].map(
                                        (file: File, index: number) => {
                                            if (file instanceof File) {
                                                return (
                                                    <SmartImage
                                                        key={`new-img-${index}`}
                                                        src={URL.createObjectURL(
                                                            file,
                                                        )}
                                                        alt={`New Image ${index + 1}`}
                                                        fit="cover"
                                                        className="h-16 w-16 rounded-md border border-dashed border-primary/40"
                                                    />
                                                );
                                            }
                                            return null;
                                        },
                                    )}
                            </div>
                        )}
                        {mode !== 'view' && (
                            <Input
                                id={field.id}
                                name={field.name}
                                type="file"
                                multiple
                                accept={field.accept}
                                tabIndex={field.tabIndex}
                                onChange={(e) =>
                                    handleMultiFileChange(
                                        field,
                                        e as React.ChangeEvent<HTMLInputElement>,
                                    )
                                }
                                disabled={processing || configDisabled}
                                className="h-11 rounded-lg border-border bg-card text-[12px] shadow-none file:text-[12px]"
                            />
                        )}
                    </div>
                ) : field.type === 'tag-input' ? (
                    <TagInput
                        id={field.id}
                        name={field.name}
                        placeholder={field.placeholder}
                        value={JSON.stringify(data[field.name] || [])}
                        onChange={setData}
                        isDisabled={isDisabled}
                    />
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
                        value={data[field.name] || ''}
                        disabled={isDisabled}
                        aria-invalid={!!errors?.[field.name]}
                        className={`h-11 rounded-lg border-border bg-card text-[13px] shadow-none focus-visible:ring-primary/30 ${field.className ?? ''}`}
                    />
                )}

                {field.hint && (
                    <p className="text-[11.5px] leading-snug text-muted-foreground">
                        {field.hint}
                    </p>
                )}
                <InputError message={errors?.[field.name]} />
            </div>
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange} modal>
            {addButton &&
                (!addButton.permission ||
                    hasPermission(permissions, [addButton.permission])) && (
                    <DialogTrigger asChild>
                        <Button
                            type={addButton.type as any}
                            className={addButton.className}
                            variant={addButton.variant as any}
                        >
                            {addButton.icon &&
                                React.createElement(addButton.icon, {
                                    className: 'me-2',
                                })}
                            {addButton.label}
                        </Button>
                    </DialogTrigger>
                )}

            <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[980px]">
                <DialogHeader className="space-y-1 border-b border-border px-6 pt-6 pb-4 text-left">
                    <DialogTitle className="text-[21px] leading-tight font-semibold tracking-tight">
                        {title}
                    </DialogTitle>
                    {description && (
                        <DialogDescription className="text-[13px] leading-relaxed">
                            {description}
                        </DialogDescription>
                    )}
                </DialogHeader>

                <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
                    <div className="max-h-[62vh] space-y-6 overflow-y-auto px-6 py-5">
                        {(fields ?? []).map((group, groupIndex) => (
                            <section key={groupIndex} className="space-y-3">
                                <div className="flex items-center gap-3">
                                    <h3 className="text-[11px] font-semibold tracking-[0.06em] whitespace-nowrap text-muted-foreground uppercase">
                                        {group.header}
                                    </h3>
                                    <span className="h-px flex-1 bg-border" />
                                </div>

                                <div
                                    className={`grid gap-4 ${gridClass[group.columns] ?? gridClass[2]}`}
                                >
                                    {(group.fields ?? []).map(renderField)}
                                </div>
                            </section>
                        ))}

                        {children}
                    </div>

                    <DialogFooter className="flex-col-reverse gap-2 border-t border-border bg-card px-6 py-4 sm:flex-row sm:justify-end">
                        {buttons.map((btn) => {
                            if (btn.key === 'cancel') {
                                return (
                                    <DialogClose asChild key={btn.key}>
                                        <Button
                                            type={btn.type as any}
                                            variant={btn.variant as any}
                                            className="h-10 rounded-lg border-border px-4"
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
                                        className={`h-10 rounded-lg px-5 font-semibold ${btn.className ?? ''}`}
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
            </DialogContent>
        </Dialog>
    );
};

export default ComplexModalForm;
