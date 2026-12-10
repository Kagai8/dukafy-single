import { SupplierReturnsRegister } from '@/components/supplier-returns/register';
import { type SupplierReturnsPageProps } from '@/components/supplier-returns/types';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head } from '@inertiajs/react';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Supplier Returns', href: '/supplier-returns' },
];

export default function SupplierReturnsIndex(props: SupplierReturnsPageProps) {
    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Supplier Returns" />

            <div className="flex h-full min-w-0 flex-1 flex-col gap-5 p-4 lg:p-6">
                <SupplierReturnsRegister {...props} />
            </div>
        </AppLayout>
    );
}
