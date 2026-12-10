import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { AlertTriangle, Loader2 as Spinner } from 'lucide-react';

interface ConfirmDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: React.ReactNode;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'destructive' | 'default';
    processing?: boolean;
    onConfirm: () => void;
}

export function ConfirmDialog({
    open,
    onOpenChange,
    title,
    description,
    confirmLabel = 'Delete',
    cancelLabel = 'Cancel',
    tone = 'destructive',
    processing = false,
    onConfirm,
}: ConfirmDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                className="gap-0 overflow-hidden p-0 sm:max-w-[420px]"
            >
                <div className="flex flex-col items-center px-6 pt-7 pb-2 text-center">
                    <span
                        className={cn(
                            'flex h-[46px] w-[46px] items-center justify-center rounded-full',
                            tone === 'destructive'
                                ? 'bg-destructive/10 text-destructive'
                                : 'bg-secondary text-primary',
                        )}
                    >
                        <AlertTriangle size={20} />
                    </span>
                    <DialogTitle className="mt-3.5 text-[16px] leading-snug font-semibold tracking-tight">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="mt-2 max-w-[300px] text-[12px] leading-relaxed text-muted-foreground">
                        {description}
                    </DialogDescription>
                </div>

                <div className="flex justify-center gap-2 px-6 pt-4 pb-6">
                    <Button
                        variant="outline"
                        className="h-9 rounded-[10px] px-4 text-[12.5px]"
                        onClick={() => onOpenChange(false)}
                        disabled={processing}
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        variant={
                            tone === 'destructive' ? 'destructive' : 'default'
                        }
                        className="h-9 rounded-[10px] px-4 text-[12.5px] font-semibold"
                        onClick={onConfirm}
                        disabled={processing}
                    >
                        {processing && <Spinner className="animate-spin" />}
                        {confirmLabel}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
