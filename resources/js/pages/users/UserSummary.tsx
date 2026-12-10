import { StatusPill } from '@/components/ui/status-pill';
import {
    Building2,
    KeyRound,
    Mail,
    ShieldCheck,
    UserCheck,
} from 'lucide-react';
import type { ElementType } from 'react';

export interface UserProfile {
    id: number;
    name: string;
    email: string;
    role_name: string;
    branch_name: string;
    warehouse_console: boolean;
    email_verified_at: string | null;
    two_factor_confirmed?: boolean;
    created_at: string;
}

function initialsOf(name: string) {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
}

export function UserSummary({ user }: { user: UserProfile }) {
    return (
        <div className="space-y-5">
            <div className="flex items-center gap-4 rounded-xl border border-border/80 bg-muted/30 px-4 py-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-[15px] font-bold text-primary-foreground">
                    {initialsOf(user.name)}
                </span>
                <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-foreground">
                        {user.name}
                    </p>
                    <p className="truncate text-[12px] text-muted-foreground">
                        {user.email}
                    </p>
                </div>
                <div className="ml-auto flex flex-wrap justify-end gap-2">
                    <StatusPill
                        status={
                            user.email_verified_at
                                ? 'email verified'
                                : 'email unverified'
                        }
                        tone={user.email_verified_at ? 'success' : 'warning'}
                    />
                    {user.two_factor_confirmed && (
                        <StatusPill status="2FA on" tone="info" />
                    )}
                </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <Detail
                    icon={ShieldCheck}
                    label="Role"
                    value={user.role_name}
                />
                <Detail
                    icon={Building2}
                    label="Branch"
                    value={user.branch_name}
                />
                <Detail
                    icon={UserCheck}
                    label="Warehouse console"
                    value={user.warehouse_console ? 'Enabled' : 'Off'}
                />
                <Detail
                    icon={KeyRound}
                    label="Joined"
                    value={user.created_at}
                />
                <Detail icon={Mail} label="Sign-in email" value={user.email} />
            </div>
        </div>
    );
}

function Detail({
    icon: Icon,
    label,
    value,
}: {
    icon: ElementType;
    label: string;
    value: string;
}) {
    return (
        <div className="flex items-start gap-3 rounded-xl border border-border/80 bg-card px-3 py-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                <Icon size={15} />
            </span>
            <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                    {label}
                </p>
                <p className="truncate text-[12.5px] text-foreground">
                    {value}
                </p>
            </div>
        </div>
    );
}
