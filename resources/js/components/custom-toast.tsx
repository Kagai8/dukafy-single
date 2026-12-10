import { useAppearance } from '@/hooks/use-appearance';
import {
    CheckCircle2,
    CircleAlert,
    Info,
    LoaderCircle,
    TriangleAlert,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';

export const CustomToast = () => {
    const { appearance } = useAppearance();

    return (
        <Toaster
            position="top-right"
            closeButton
            gap={10}
            offset={16}
            mobileOffset={12}
            theme={appearance}
            icons={{
                success: (
                    <CheckCircle2 className="h-[18px] w-[18px] text-success" />
                ),
                error: (
                    <CircleAlert className="h-[18px] w-[18px] text-destructive" />
                ),
                info: <Info className="h-[18px] w-[18px] text-primary" />,
                warning: (
                    <TriangleAlert className="h-[18px] w-[18px] text-warning" />
                ),
                loading: (
                    <LoaderCircle className="h-[18px] w-[18px] animate-spin text-muted-foreground" />
                ),
            }}
            toastOptions={{
                unstyled: false,
                classNames: {
                    toast: 'group !items-start !gap-3 !rounded-2xl !border !border-border !bg-popover !px-4 !py-3.5 !text-popover-foreground !shadow-[0_20px_45px_-24px_rgba(16,35,26,0.45)]',
                    icon: '!mt-0 !h-[18px] !w-[18px]',
                    content: '!gap-0.5',
                    title: '!text-[13px] !font-semibold !text-foreground',
                    description:
                        '!text-[12px] !leading-snug !text-muted-foreground',
                    actionButton:
                        '!ml-2 !h-auto !rounded-md !bg-transparent !px-1.5 !py-0.5 !text-[12px] !font-semibold !text-primary hover:!bg-secondary',
                    cancelButton:
                        '!rounded-lg !bg-muted !px-3 !py-1.5 !text-[12px] !font-medium !text-foreground',
                    closeButton:
                        '!left-auto !right-1.5 !top-1.5 !border-border !bg-popover !text-muted-foreground hover:!text-foreground',
                },
            }}
        />
    );
};

export { toast };
