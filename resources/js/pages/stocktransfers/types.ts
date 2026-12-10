export interface StockTransferItem {
    product_id: number;
    quantity: number;
    product_name?: string;
    product_sku?: string;
    unit_code?: string | null;
}

export interface StockTransfer {
    id: number;
    reference: string;
    source_branch: string;
    destination_branch: string;
    source_branch_id: number;
    destination_branch_id: number;
    transfer_date: string;
    status: 'draft' | 'initiated' | 'accepted' | 'denied' | 'sent' | 'received';
    approved_status: 'pending' | 'approved' | 'rejected';
    approved_by: string | null;
    approved_at: string | null;
    received_by: string | null;
    received_at: string | null;
    user_name: string;
    notes: string | null;
    created_at: string;
    delivery_type: string | null;
    assigned_to_user_name: string | null;
    driver_name?: string | null;
    vehicle_name?: string | null;
    carrier_name: string | null;
    contact_number: string | null;
    tracking_reference: string | null;
    delivery_time: string | null;
    delivery_cost?: number | null;
    delivery_cost_paid?: boolean;
    delivery_payment_timing_label?: string | null;
    items: StockTransferItem[];
}
