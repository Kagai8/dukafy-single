/* eslint-disable @typescript-eslint/no-explicit-any */
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { FilterDefinition } from '@/types/reports';
import { router } from '@inertiajs/react';
import { Filter, RotateCcw } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { route } from 'ziggy-js';

interface FilterGridProps {
    lookups: {
        brands: any[];
        categories: any[];
        branches: any[];
        suppliers: any[];
        products: any[];
        [key: string]: any[];
    };
    filters: any;
    config: FilterDefinition[];
    routeName: string;
}

const RESERVED_KEYS = ['tab', 'page', 'perPage', 'sort', 'direction', 'search'];

const isActiveValue = (value: any) =>
    value !== undefined && value !== null && value !== '' && value !== 'all';

export const FilterGrid: React.FC<FilterGridProps> = ({
    lookups,
    filters,
    config,
    routeName,
}) => {
    const [pending, setPending] = useState<Record<string, string>>({});

    useEffect(() => {
        const syncValues: Record<string, string> = {};
        config.forEach((filter) => {
            if (filter.type === 'range' || filter.type === 'date-range') {
                syncValues[filter.fields[0]] = filters[filter.fields[0]] || '';
                syncValues[filter.fields[1]] = filters[filter.fields[1]] || '';
            }

            if (filter.type === 'text') {
                syncValues[filter.id] = filters[filter.id] || '';
            }
        });
        setPending(syncValues);
    }, [filters, config]);

    const activeCount = useMemo(
        () =>
            Object.entries(filters ?? {}).filter(
                ([key, value]) =>
                    !RESERVED_KEYS.includes(key) && isActiveValue(value),
            ).length,
        [filters],
    );

    const hasRangeFilters = config.some(
        (filter) => filter.type === 'range' || filter.type === 'date-range',
    );

    const applyFilters = (updates: any) => {
        router.get(
            route(routeName),
            {
                ...filters,
                ...pending,
                ...updates,
                page: 1,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const handleReset = () => {
        router.get(route(routeName), { tab: filters.tab, branch_id: 'all' });
    };

    const handleLocalChange = (field: string, value: string) => {
        setPending((prev) => ({ ...prev, [field]: value }));
    };

    return (
        <div className="space-y-4 card-surface p-4 lg:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary">
                        <Filter size={15} />
                    </span>
                    <div>
                        <p className="text-[13px] font-semibold text-foreground">
                            Filters
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                            {activeCount > 0
                                ? `${activeCount} filter${activeCount === 1 ? '' : 's'} applied`
                                : 'Narrow the report by branch, period or party'}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {hasRangeFilters && (
                        <Button
                            size="sm"
                            className="h-9 bg-primary text-primary-foreground hover:bg-primary/90"
                            onClick={() => applyFilters({})}
                        >
                            Apply filters
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-9 gap-1.5 border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                        onClick={handleReset}
                        title="Reset filters"
                    >
                        <RotateCcw size={14} />
                        Reset
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {config.map((filter) => (
                    <div key={filter.id} className="space-y-1.5">
                        <Label className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                            {filter.label}
                        </Label>

                        {filter.type === 'select' && (
                            <SearchableSelect
                                options={[
                                    ...(filter.id === 'branch_id'
                                        ? [
                                              {
                                                  label: 'All branches',
                                                  value: 'all',
                                              },
                                          ]
                                        : []),
                                    ...(lookups[filter.lookupKey] || []).map(
                                        (option: any) => ({
                                            label:
                                                option.name ||
                                                option.label ||
                                                'Unknown',
                                            value: String(
                                                option.id || option.value,
                                            ),
                                        }),
                                    ),
                                ]}
                                value={
                                    filters[filter.id] ||
                                    (filter.id === 'branch_id' ? 'all' : '')
                                }
                                onChange={(value) =>
                                    applyFilters({ [filter.id]: value })
                                }
                                placeholder={filter.placeholder || 'Select…'}
                            />
                        )}

                        {filter.type === 'range' && (
                            <div className="flex items-center gap-2">
                                <Input
                                    type="number"
                                    placeholder="Min"
                                    className="h-9"
                                    value={pending[filter.fields[0]] || ''}
                                    onChange={(event) =>
                                        handleLocalChange(
                                            filter.fields[0],
                                            event.target.value,
                                        )
                                    }
                                    onKeyDown={(event) =>
                                        event.key === 'Enter' &&
                                        applyFilters({})
                                    }
                                />
                                <span className="text-xs text-muted-foreground">
                                    to
                                </span>
                                <Input
                                    type="number"
                                    placeholder="Max"
                                    className="h-9"
                                    value={pending[filter.fields[1]] || ''}
                                    onChange={(event) =>
                                        handleLocalChange(
                                            filter.fields[1],
                                            event.target.value,
                                        )
                                    }
                                    onKeyDown={(event) =>
                                        event.key === 'Enter' &&
                                        applyFilters({})
                                    }
                                />
                            </div>
                        )}

                        {filter.type === 'date-range' && (
                            <div className="flex items-center gap-2">
                                <Input
                                    type="date"
                                    className="h-9 w-full text-xs"
                                    value={pending[filter.fields[0]] || ''}
                                    onChange={(event) =>
                                        handleLocalChange(
                                            filter.fields[0],
                                            event.target.value,
                                        )
                                    }
                                />
                                <span className="text-xs text-muted-foreground">
                                    to
                                </span>
                                <Input
                                    type="date"
                                    className="h-9 w-full text-xs"
                                    value={pending[filter.fields[1]] || ''}
                                    onChange={(event) =>
                                        handleLocalChange(
                                            filter.fields[1],
                                            event.target.value,
                                        )
                                    }
                                />
                            </div>
                        )}

                        {filter.type === 'text' && (
                            <Input
                                className="h-9"
                                placeholder={
                                    filter.placeholder || 'Type to search…'
                                }
                                value={pending[filter.id] || ''}
                                onChange={(event) =>
                                    handleLocalChange(
                                        filter.id,
                                        event.target.value,
                                    )
                                }
                                onBlur={() => {
                                    if (
                                        (pending[filter.id] || '') !==
                                        (filters[filter.id] || '')
                                    ) {
                                        applyFilters({});
                                    }
                                }}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault();
                                        applyFilters({});
                                    }
                                }}
                            />
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default FilterGrid;
