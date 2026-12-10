export interface SupplierReturnItemRow {
    product: string;
    sku: string | null;
    quantity: number;
    unit_cost: number;
    amount: number;
}

export interface SupplierReturnRow {
    id: number;
    return_number: string;
    return_date: string | null;
    supplier: string;
    source_reference: string | null;
    reason: string | null;
    credit_status: 'pending' | 'received';
    credit_reference: string | null;
    credit_received_at: string | null;
    total_amount: number;
    notes: string | null;
    status: 'active' | 'cancelled';
    processed_by: string | null;
    units_out: number;
    items: SupplierReturnItemRow[];
}

export interface SupplierReturnStats {
    returns: number;
    units_out: number;
    pending_total: number;
    pending_count: number;
    received_total: number;
}

export interface SupplierReturnFilters {
    search?: string | null;
    date_from?: string | null;
    date_to?: string | null;
    credit_status?: string | null;
    status?: string | null;
}

export interface SupplierOption {
    id: number;
    name: string;
}

export interface SupplierProductOption {
    id: number;
    name: string;
    sku: string | null;
    cost_price: number;
}

export interface SupplierLookupItem {
    item_id: number;
    product_id: number;
    name: string;
    sku: string | null;
    quantity: number;
    returnable: number;
    unit_cost: number;
}

export interface SupplierLookupDoc {
    id: number;
    reference: string;
    date: string | null;
    supplier: string | null;
    total: number;
    items: SupplierLookupItem[];
}

export interface SupplierLine {
    key: number;
    product_id: string;
    quantity: number;
    unit_cost: number;
}

export interface SupplierStock {
    product_id: number;
    current_stock: number;
}

export interface SupplierReturnsPageProps {
    returns: {
        data: SupplierReturnRow[];
        links: Array<{ active: boolean; label: string; url: string | null }>;
        from: number;
        to: number;
        total: number;
    };
    stats: SupplierReturnStats;
    suppliers: SupplierOption[];
    products: SupplierProductOption[];
    reasons: string[];
    /** On-hand units per product, used to warn before submitting. */
    stock?: SupplierStock[];
    filters: SupplierReturnFilters;
    can: { process: boolean };
}
