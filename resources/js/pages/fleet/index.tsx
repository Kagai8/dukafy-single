import { AssignmentsTab } from '@/components/fleet/assignments-tab';
import { DriversTab } from '@/components/fleet/drivers-tab';
import { FuelTab } from '@/components/fleet/fuel-tab';
import {
    type AssignmentRow,
    type BranchOption,
    type DriverOption,
    type DriverRow,
    type FleetCan,
    type FleetOption,
    type FleetStats,
    type FuelFilters,
    type FuelRow,
    type VehicleOption,
    type VehicleRow,
} from '@/components/fleet/types';
import { VehiclesTab } from '@/components/fleet/vehicles-tab';
import { PageHeader } from '@/components/page-header';
import { StatCard, StatStrip } from '@/components/stat-strip';
import AppLayout from '@/layouts/app-layout';
import { formatCurrency } from '@/lib/utils';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import { CalendarClock, Fuel, Truck, Users } from 'lucide-react';

const breadcrumbs: BreadcrumbItem[] = [{ title: 'Fleet', href: '/fleet' }];

interface TabOption {
    id: string;
    label: string;
    icon: string;
}

interface FleetIndexProps {
    tab: string;
    tabs: TabOption[];
    vehicles: VehicleRow[];
    drivers: DriverRow[];
    assignments: AssignmentRow[];
    fuelEntries: FuelRow[];
    branches: BranchOption[];
    vehicleOptions: VehicleOption[];
    driverOptions: DriverOption[];
    stats: FleetStats;
    can: FleetCan;
    fuelTypes: FleetOption[];
    paymentMethods: FleetOption[];
    filters: FuelFilters;
}

const tabIcons: Record<string, typeof Truck> = {
    vehicles: Truck,
    drivers: Users,
    assignments: CalendarClock,
    fuel: Fuel,
};

const tabDescriptions: Record<string, string> = {
    vehicles:
        'Company and branch vehicles, the driver rostered today and their fuel spend.',
    drivers:
        'The roster — phone, licence and today’s vehicle. Drivers are recorded by the dispatcher.',
    assignments:
        'Who drives what, day by day — upcoming first, with the last 30 days kept for reference.',
    fuel: 'Money issued as start amounts or top-ups, minus any change brought back — filtered by vehicle, type or date.',
};

export default function FleetIndex({
    tab,
    tabs,
    vehicles,
    drivers,
    assignments,
    fuelEntries,
    branches,
    vehicleOptions,
    driverOptions,
    stats,
    can,
    fuelTypes,
    paymentMethods,
    filters,
}: FleetIndexProps) {
    const go = (query: Record<string, string | number>) =>
        router.get(
            '/fleet',
            { ...filters, ...query },
            { preserveState: true, preserveScroll: true },
        );

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Fleet" />

            <div className="flex h-full min-w-0 flex-1 flex-col gap-5 p-4 lg:p-6">
                <PageHeader
                    title="Fleet"
                    eyebrow="Transport"
                    description="Vehicles, drivers, daily assignments and the fuel the fleet consumes."
                />

                <div className="-mx-1 flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {tabs.map((item) => {
                        const Icon = tabIcons[item.id] ?? Truck;
                        const active = item.id === tab;

                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => !active && go({ tab: item.id })}
                                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-all ${
                                    active
                                        ? 'bg-card text-primary shadow-sm ring-1 ring-border'
                                        : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
                                }`}
                            >
                                <Icon
                                    size={15}
                                    className={active ? 'text-primary' : ''}
                                />
                                {item.label}
                            </button>
                        );
                    })}
                </div>

                <p className="-mt-2 px-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    {tabDescriptions[tab] ?? tabDescriptions.vehicles}
                </p>

                <StatStrip>
                    <StatCard
                        label="Vehicles"
                        value={stats.vehicles_active}
                        hint={`${stats.vehicles_total} in the fleet`}
                        icon={Truck}
                        tone="primary"
                    />
                    <StatCard
                        label="Drivers"
                        value={stats.drivers_active}
                        hint={`${stats.drivers_total} on the roster`}
                        icon={Users}
                        tone="info"
                    />
                    <StatCard
                        label="Assigned today"
                        value={stats.assignments_today}
                        hint={
                            stats.assignments_today > 0
                                ? 'Drivers on the road today'
                                : 'No driver rostered today'
                        }
                        icon={CalendarClock}
                        tone={
                            stats.assignments_today > 0 ? 'success' : 'neutral'
                        }
                    />
                    <StatCard
                        label="Fuel cost"
                        value={formatCurrency(stats.fuel_cost)}
                        hint="Issued less change returned"
                        icon={Fuel}
                        tone={stats.fuel_cost < 0 ? 'danger' : 'success'}
                    />
                </StatStrip>

                <div className="flex flex-col gap-4">
                    {tab === 'vehicles' && (
                        <VehiclesTab
                            vehicles={vehicles}
                            branches={branches}
                            can={can}
                        />
                    )}

                    {tab === 'drivers' && (
                        <DriversTab drivers={drivers} can={can} />
                    )}

                    {tab === 'assignments' && (
                        <AssignmentsTab
                            assignments={assignments}
                            vehicleOptions={vehicleOptions}
                            driverOptions={driverOptions}
                            can={can}
                        />
                    )}

                    {tab === 'fuel' && (
                        <FuelTab
                            vehicles={vehicles}
                            fuelEntries={fuelEntries}
                            vehicleOptions={vehicleOptions}
                            fuelTypes={fuelTypes}
                            paymentMethods={paymentMethods}
                            filters={filters}
                            can={can}
                        />
                    )}
                </div>
            </div>
        </AppLayout>
    );
}
