import { ConfirmDialog } from '@/components/confirm-dialog';

interface Props {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    itemCount?: number;
}

export default function ClearCartModal({
    open,
    onClose,
    onConfirm,
    itemCount = 0,
}: Props) {
    return (
        <ConfirmDialog
            open={open}
            onOpenChange={(next) => !next && onClose()}
            title="Clear this sale?"
            confirmLabel="Clear sale"
            description={
                <span className="block space-y-2">
                    <span className="block">
                        {itemCount > 0
                            ? `All ${itemCount} item${itemCount === 1 ? '' : 's'} on the current ticket will be removed.`
                            : 'All items on the current ticket will be removed.'}
                    </span>
                    <span className="block">This action cannot be undone.</span>
                </span>
            }
            onConfirm={onConfirm}
        />
    );
}
