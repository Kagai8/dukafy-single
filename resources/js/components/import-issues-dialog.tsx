import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

interface ImportIssuesDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    errors: string[];
    noun?: string;
}

export function ImportIssuesDialog({
    open,
    onOpenChange,
    errors,
    noun = 'rows',
}: ImportIssuesDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Some {noun} weren’t imported</DialogTitle>
                    <DialogDescription>
                        Fix these rows in the spreadsheet, then import the file
                        again. Rows that already went through are saved.
                    </DialogDescription>
                </DialogHeader>

                <div className="max-h-[45vh] overflow-y-auto rounded-xl border border-border bg-card p-3">
                    <ul className="space-y-2">
                        {errors.map((reason, index) => (
                            <li
                                key={index}
                                className="flex gap-2 text-[13px] leading-relaxed text-foreground"
                            >
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
                                <span>{reason}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                <DialogFooter>
                    <Button onClick={() => onOpenChange(false)}>Got it</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
