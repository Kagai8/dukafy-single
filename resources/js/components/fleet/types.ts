export interface VehicleRow {
    id: number;
    name: string;
    plate_number: string;
    type: string;
    type_label: string;
    capacity_units: number | null;
    is_active: boolean;
    notes: string | null;
    branch_id: number | null;
    branch_name: string | null;
    driver_today: string | null;
    fuel_out: number;
    fuel_returned: number;
    fuel_cost: number;
    dispatches_30d: number;
}

export interface DriverRow {
    id: number;
    name: string;
    phone: string | null;
    license_number: string | null;
    is_active: boolean;
    notes: string | null;
    vehicle_today: string | null;
    upcoming_assignments: number;
    dispatches_30d: number;
}

export interface AssignmentRow {
    id: number;
    vehicle_id: number;
    vehicle: string;
    plate_number: string | null;
    driver_id: number;
    driver: string;
    date: string;
    is_today: boolean;
    notes: string | null;
}

export interface FuelRow {
    id: number;
    vehicle_id: number;
    vehicle: string;
    plate_number: string | null;
    entry_type: 'start_amount' | 'top_up' | 'change';
    entry_label: string;
    date: string;
    amount: number;
    paid_via: string | null;
    paid_via_label: string | null;
    receipt_number: string | null;
    litres: number | null;
    odometer: number | null;
    notes: string | null;
    by: string | null;
}

export interface BranchOption {
    id: number;
    name: string;
    code: string | null;
}

export interface VehicleOption {
    id: number;
    name: string;
    plate_number: string;
}

export interface DriverOption {
    id: number;
    name: string;
}

export interface FleetCan {
    manageFleet: boolean;
    logFuel: boolean;
    companyFleet: boolean;
}

export interface FleetStats {
    vehicles_total: number;
    vehicles_active: number;
    drivers_total: number;
    drivers_active: number;
    assignments_today: number;
    fuel_cost: number;
}

export const vehicleTypeOptions = [
    { value: 'truck', label: 'Truck' },
    { value: 'van', label: 'Van' },
    { value: 'pickup', label: 'Pickup' },
    { value: 'car', label: 'Car' },
    { value: 'motorcycle', label: 'Motorcycle' },
    { value: 'other', label: 'Other' },
];

export interface FleetOption {
    id: string | number;
    name: string;
}

export interface FuelFilters {
    tab?: string;
    fuel_vehicle?: number | null;
    fuel_type?: string | null;
    fuel_from?: string | null;
    fuel_to?: string | null;
}
