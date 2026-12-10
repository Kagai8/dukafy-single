export interface ReturnItemRow {
    product: string;
    sku: string | null;
    quantity: number;
    unit_price: number;
    amount: number;
    disposition: 'restore' | 'damaged';
}

export interface ReturnRow {
    id: number;
    return_number: string;
    return_date: string | null;
    branch: string | null;
    branch_code: string | null;
    customer: string;
    customer_number: string | null;
    source_type: string;
    source_reference: string | null;
    reason: string | null;
    settlement: 'refund' | 'credit_note';
    refund_method: string | null;
    refund_reference: string | null;
    credit_note_number: string | null;
    total_amount: number;
    refunded_amount: number;
    notes: string | null;
    status: 'active' | 'cancelled';
    processed_by: string | null;
    restored_units: number;
    damaged_units: number;
    items: ReturnItemRow[];
}

export interface ReturnStats {
    returns: number;
    restored: number;
    damaged: number;
    refunded: number;
    credit_notes: number;
}

export interface ReturnFilters {
    search?: string | null;
    date_from?: string | null;
    date_to?: string | null;
    settlement?: string | null;
    status?: string | null;
    branch_id?: number | null;
}

export interface BranchOption {
    id: number;
    name: string;
    code: string | null;
    sells_to_customers: boolean;
}

export interface ProductOption {
    id: number;
    name: string;
    sku: string | null;
    retail_price: number;
    tracks_serial?: boolean;
}

export interface CustomerOption {
    id: number;
    name: string;
    number: string | null;
}

export interface LookupItem {
    item_id: number;
    product_id: number;
    name: string;
    sku: string | null;
    quantity: number;
    returnable: number;
    unit_price: number;
    tracks_serial?: boolean;
    serials?: string[];
    warranty_type?: string | null;
    warranty_expires_at?: string | null;
}

export interface LookupDoc {
    type: 'invoice' | 'pos';
    id: number;
    reference: string;
    date: string | null;
    customer: string | null;
    total: number;
    items: LookupItem[];
}

export interface WalkLine {
    key: number;
    product_id: string;
    quantity: number;
    unit_price: number;
    disposition: 'restore' | 'damaged';
    serialsText?: string;
}

export interface ReturnsPageProps {
    returns: {
        data: ReturnRow[];
        links: Array<{ active: boolean; label: string; url: string | null }>;
        from: number;
        to: number;
        total: number;
    };
    stats: ReturnStats;
    branches: BranchOption[];
    products: ProductOption[];
    customers: CustomerOption[];
    refund_methods: string[];
    reasons: string[];
    filters: ReturnFilters;
    can: { process: boolean };
}
