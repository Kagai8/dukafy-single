import type { StkStatus } from '@/components/payment/types';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Ban, CheckCircle2, Loader2, SmartphoneNfc } from 'lucide-react';

interface MpesaStatusDialogProps {
    status: StkStatus;
    error: string;
    onClose: () => void;
}

export function MpesaStatusDialog({
    status,
    error,
    onClose,
}: MpesaStatusDialogProps) {
    if (status === 'idle') return null;

    const dismissible = status === 'failed' || status === 'success';

    return (
        <Dialog
            open
            onOpenChange={() => {
                if (dismissible) onClose();
            }}
        >
            <DialogContent className="gap-0 py-8 text-center sm:max-w-sm">
                {status === 'sending' && (
                    <div className="flex flex-col items-center gap-3">
                        <Loader2 className="h-12 w-12 animate-spin text-primary" />
                        <div>
                            <DialogTitle className="text-[15px] font-semibold">
                                Contacting Safaricom
                            </DialogTitle>
                            <DialogDescription className="mt-1 text-[12px]">
                                Sending the STK push…
                            </DialogDescription>
                        </div>
                    </div>
                )}
                {status === 'verifying' && (
                    <div className="flex flex-col items-center gap-3">
                        <Loader2 className="h-12 w-12 animate-spin text-primary" />
                        <div>
                            <DialogTitle className="text-[15px] font-semibold">
                                Checking records
                            </DialogTitle>
                            <DialogDescription className="mt-1 text-[12px]">
                                Searching for this M-Pesa payment…
                            </DialogDescription>
                        </div>
                    </div>
                )}
                {status === 'waiting_for_pin' && (
                    <div className="flex flex-col items-center gap-3">
                        <div className="relative">
                            <SmartphoneNfc className="h-14 w-14 animate-pulse text-primary" />
                            <span className="absolute top-0 right-0 flex h-3.5 w-3.5">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" />
                                <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-primary" />
                            </span>
                        </div>
                        <div>
                            <DialogTitle className="text-[15px] font-semibold">
                                Waiting for PIN
                            </DialogTitle>
                            <DialogDescription className="mt-1 text-[12px]">
                                Ask the customer to enter their M-Pesa PIN.
                            </DialogDescription>
                        </div>
                    </div>
                )}
                {status === 'success' && (
                    <div className="flex flex-col items-center gap-3 duration-300 animate-in zoom-in">
                        <CheckCircle2 className="h-14 w-14 text-primary" />
                        <div>
                            <DialogTitle className="text-[15px] font-semibold">
                                Payment confirmed
                            </DialogTitle>
                            <DialogDescription className="mt-1 text-[12px]">
                                The M-Pesa code has been attached to this
                                payment.
                            </DialogDescription>
                        </div>
                    </div>
                )}
                {status === 'failed' && (
                    <div className="flex flex-col items-center gap-3 duration-300 animate-in zoom-in">
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                            <Ban size={26} />
                        </span>
                        <div>
                            <DialogTitle className="text-[15px] font-semibold">
                                Verification failed
                            </DialogTitle>
                            <DialogDescription className="mt-1 px-4 text-[12px]">
                                {error}
                            </DialogDescription>
                        </div>
                        <Button
                            variant="outline"
                            className="h-9 rounded-lg px-4 text-[12px]"
                            onClick={onClose}
                        >
                            Close
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
