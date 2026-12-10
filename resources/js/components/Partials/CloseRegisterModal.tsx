import { toast } from '@/components/custom-toast';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { router } from '@inertiajs/react';
import { Loader2, LockKeyhole } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { route } from 'ziggy-js';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    sessionStart: string;
}

export default function CloseRegisterModal({
    isOpen,
    onClose,
    sessionStart,
}: Props) {
    const [closingCash, setClosingCash] = useState('');
    const [notes, setNotes] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setClosingCash('');
            setNotes('');
        }
    }, [isOpen]);

    const handleCloseShift = (e: React.FormEvent) => {
        e.preventDefault();
        if (!closingCash)
            return toast.error('Enter the closing cash amount first.');

        setLoading(true);
        router.post(
            route('pos.close-session'),
            {
                closing_cash: parseFloat(closingCash),
                notes,
            },
            {
                onSuccess: () => {
                    setLoading(false);
                    onClose();
                },
                onError: () => {
                    setLoading(false);
                    toast.error('Could not close this shift.');
                },
            },
        );
    };

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(open) => !open && !loading && onClose()}
        >
            <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[430px]">
                <div className="flex items-start gap-3 border-b border-border px-5 pt-5 pb-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
                        <LockKeyhole size={17} />
                    </span>
                    <div>
                        <DialogTitle className="text-[17px] font-semibold tracking-tight">
                            Close register
                        </DialogTitle>
                        <DialogDescription className="mt-0.5 text-[12px]">
                            End the shift opened at {sessionStart}.
                        </DialogDescription>
                    </div>
                </div>

                <form onSubmit={handleCloseShift}>
                    <div className="space-y-4 px-5 py-4">
                        <div className="space-y-1.5">
                            <label className="text-[12px] font-semibold">
                                Closing cash amount
                            </label>
                            <div className="relative">
                                <span className="absolute top-3 left-3 text-[12px] font-medium text-muted-foreground">
                                    KSh
                                </span>
                                <Input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    placeholder="0"
                                    className="h-11 rounded-lg border-border pl-11 text-[15px] font-semibold tabular"
                                    value={closingCash}
                                    onChange={(e) =>
                                        setClosingCash(e.target.value)
                                    }
                                    autoFocus
                                />
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                                Count the physical cash in the drawer.
                            </p>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-[12px] font-semibold">
                                Notes{' '}
                                <span className="font-normal text-muted-foreground">
                                    (optional)
                                </span>
                            </label>
                            <Input
                                placeholder="Any discrepancies to record?"
                                className="h-11 rounded-lg border-border text-[13px]"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="flex justify-end gap-2 border-t border-border bg-card px-5 py-4">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-10 rounded-lg px-4"
                            onClick={onClose}
                            disabled={loading}
                        >
                            Keep shift open
                        </Button>
                        <Button
                            type="submit"
                            variant="destructive"
                            className="h-10 rounded-lg px-4 font-semibold"
                            disabled={loading}
                        >
                            {loading && (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            )}
                            Close shift
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
