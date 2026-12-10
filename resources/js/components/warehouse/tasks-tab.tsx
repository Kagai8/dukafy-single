import { ConfirmDialog } from '@/components/confirm-dialog';
import { toast } from '@/components/custom-toast';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    CheckCircle2,
    ClipboardList,
    Clock,
    Link2,
    ListChecks,
    Play,
    Plus,
    ScrollText,
    UserRound,
    Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';

export type TaskSub = 'mine' | 'everyone' | 'done';

export interface TaskLinked {
    label: string;
    open_url: string;
}

export interface TaskRow {
    id: number;
    type: string;
    type_label: string;
    title: string;
    instructions: string | null;
    status: string;
    priority: string;
    assigned_to_id: number | null;
    assignee: string | null;
    due_at: string | null;
    due_label: string | null;
    is_overdue: boolean;
    started: boolean;
    created_by: string | null;
    created_at: string | null;
    completed_by: string | null;
    closed_at: string | null;
    linked: TaskLinked | null;
}

export interface TaskStats {
    mine: number;
    live: number;
    overdue: number;
    unassigned: number;
    done_week: number;
}

export interface TaskTeamLoadRow {
    id: number;
    name: string;
    open: number;
    overdue: number;
    done_week: number;
}

export interface TaskDone {
    rows: TaskRow[];
    counts: { all: number; done: number; cancelled: number };
}

export interface TaskAssignee {
    id: number;
    name: string;
}

export interface TaskOption {
    value: number;
    label: string;
}

export interface TaskOptions {
    putaway: TaskOption[];
    count: TaskOption[];
    dispatch: TaskOption[];
}

const typeLabels: Record<string, string> = {
    general: 'General',
    putaway: 'Putaway',
    count: 'Cycle count',
    dispatch: 'Dispatch load',
};

const statusTone: Record<string, string> = {
    open: 'border-primary/30 bg-primary/10 text-primary',
    in_progress: 'border-warning/30 bg-warning/10 text-warning',
    done: 'border-success/30 bg-success/10 text-success',
    cancelled: 'border-border bg-muted text-muted-foreground',
};

const statusLabel: Record<string, string> = {
    open: 'Open',
    in_progress: 'In progress',
    done: 'Done',
    cancelled: 'Cancelled',
};

export function TasksTab({
    branchId,
    branchName,
    sub,
    currentUserId,
    tasks,
    stats,
    done,
    teamLoad,
    assignees,
    options,
    can,
}: {
    branchId: number;
    branchName: string;
    sub: TaskSub;
    currentUserId: number;
    tasks: TaskRow[];
    stats: TaskStats;
    done: TaskDone | null;
    teamLoad: TaskTeamLoadRow[] | null;
    assignees: TaskAssignee[];
    options: TaskOptions | null;
    can: {
        manageTasks: boolean;
        performTasks: boolean;
        viewEveryoneTasks: boolean;
    };
}) {
    const [taskOpen, setTaskOpen] = useState(false);
    const [taskSaving, setTaskSaving] = useState(false);
    const [type, setType] = useState('general');
    const [title, setTitle] = useState('');
    const [instructions, setInstructions] = useState('');
    const [assigneeId, setAssigneeId] = useState('none');
    const [dueDate, setDueDate] = useState('');
    const [priority, setPriority] = useState('normal');
    const [sourceId, setSourceId] = useState('');

    const [assigning, setAssigning] = useState<TaskRow | null>(null);
    const [assignSaving, setAssignSaving] = useState(false);
    const [newAssignee, setNewAssignee] = useState('none');

    const [completing, setCompleting] = useState<TaskRow | null>(null);
    const [cancelling, setCancelling] = useState<TaskRow | null>(null);
    const [cancelSaving, setCancelSaving] = useState(false);
    const [busyId, setBusyId] = useState<number | null>(null);

    const sourceChoices = useMemo(() => {
        if (type === 'general') return [];
        const key = type as keyof TaskOptions;

        return options?.[key] ?? [];
    }, [type, options]);

    const goSub = (next: TaskSub) => {
        if (next === sub) return;

        router.get(
            '/warehousing',
            { branch: branchId, tab: 'tasks', sub: next },
            { preserveScroll: true, preserveState: true },
        );
    };

    const openTask = () => {
        setType('general');
        setTitle('');
        setInstructions('');
        setAssigneeId('none');
        setDueDate('');
        setPriority('normal');
        setSourceId('');
        setTaskOpen(true);
    };

    const submitTask = () => {
        if (!title.trim()) {
            return toast.error('Give the task a short title.');
        }

        if (type !== 'general' && !sourceId) {
            return toast.error('Pick the work this task is for.');
        }

        setTaskSaving(true);
        router.post(
            '/warehousing/tasks',
            {
                branch_id: branchId,
                type,
                title: title.trim(),
                instructions: instructions.trim() || null,
                assigned_to_id:
                    assigneeId === 'none' ? null : Number(assigneeId),
                due_at: dueDate || null,
                priority,
                source_id: type === 'general' ? null : Number(sourceId),
            },
            {
                preserveScroll: true,
                onSuccess: () => setTaskOpen(false),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not create the task.',
                    ),
                onFinish: () => setTaskSaving(false),
            },
        );
    };

    const openAssign = (task: TaskRow) => {
        setAssigning(task);
        setNewAssignee(
            task.assigned_to_id === null ? 'none' : String(task.assigned_to_id),
        );
    };

    const submitAssign = () => {
        if (!assigning) return;

        setAssignSaving(true);
        router.post(
            `/warehousing/tasks/${assigning.id}/assign`,
            {
                assigned_to_id:
                    newAssignee === 'none' ? null : Number(newAssignee),
            },
            {
                preserveScroll: true,
                onSuccess: () => setAssigning(null),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not reassign that task.',
                    ),
                onFinish: () => setAssignSaving(false),
            },
        );
    };

    const postStatus = (
        task: TaskRow,
        action: 'start' | 'complete',
        onDone?: () => void,
    ) => {
        setBusyId(task.id);
        router.post(
            `/warehousing/tasks/${task.id}/${action}`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => onDone?.(),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not update that task.',
                    ),
                onFinish: () => setBusyId(null),
            },
        );
    };

    const requestComplete = (task: TaskRow) => {
        if (task.linked) {
            setCompleting(task);
            return;
        }

        postStatus(task, 'complete');
    };

    const submitCancel = () => {
        if (!cancelling) return;

        setCancelSaving(true);
        router.post(
            `/warehousing/tasks/${cancelling.id}/cancel`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => setCancelling(null),
                onError: (errors: Record<string, string>) =>
                    toast.error(
                        Object.values(errors)[0] ??
                            'Could not cancel that task.',
                    ),
                onFinish: () => setCancelSaving(false),
            },
        );
    };

    const isMine = (task: TaskRow) => task.assigned_to_id === currentUserId;

    const canStart = (task: TaskRow) =>
        can.performTasks &&
        task.status === 'open' &&
        (task.assigned_to_id === null || isMine(task) || can.manageTasks);

    const canComplete = (task: TaskRow) =>
        can.performTasks &&
        task.assigned_to_id !== null &&
        (isMine(task) || can.manageTasks);

    const actionsFor = (task: TaskRow) => {
        const busy = busyId === task.id;

        return (
            <>
                {canStart(task) && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        disabled={busy}
                        onClick={() => postStatus(task, 'start')}
                    >
                        <Play className="mr-1 h-3 w-3" />
                        {task.assigned_to_id === null ? 'Claim' : 'Start'}
                    </Button>
                )}
                {canComplete(task) && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        disabled={busy}
                        onClick={() => requestComplete(task)}
                    >
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                        Complete
                    </Button>
                )}
                {can.manageTasks && (
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                        disabled={busy}
                        onClick={() => openAssign(task)}
                    >
                        <UserRound className="mr-1 h-3 w-3" />
                        Assign
                    </Button>
                )}
                {can.manageTasks && (
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => setCancelling(task)}
                    >
                        Cancel
                    </Button>
                )}
            </>
        );
    };

    const subTabs: {
        id: TaskSub;
        label: string;
        hint: string;
        icon: typeof ListChecks;
    }[] = [
        { id: 'mine', label: 'My tasks', hint: 'Live', icon: UserRound },
        ...(can.viewEveryoneTasks
            ? [
                  {
                      id: 'everyone' as TaskSub,
                      label: 'Everyone',
                      hint: 'Live',
                      icon: Users,
                  },
              ]
            : []),
        {
            id: 'done',
            label: 'Done',
            hint: 'Read-only',
            icon: ScrollText,
        },
    ];

    const rows = sub === 'done' ? (done?.rows ?? []) : tasks;

    return (
        <div className="flex flex-col gap-4">
            <div className="-mx-1 flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {subTabs.map((entry) => {
                    const Icon = entry.icon;
                    const active = entry.id === sub;

                    return (
                        <button
                            key={entry.id}
                            type="button"
                            onClick={() => goSub(entry.id)}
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
                            {entry.label}
                            <span className="text-[10.5px] font-normal text-muted-foreground/80">
                                {entry.hint}
                            </span>
                        </button>
                    );
                })}
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <SummaryCard
                    label={sub === 'everyone' ? "Everyone's open" : 'My open'}
                    value={String(sub === 'everyone' ? stats.live : stats.mine)}
                    hint={
                        sub === 'everyone'
                            ? 'Live at this branch'
                            : 'Assigned to you, still live'
                    }
                    icon={
                        sub === 'everyone' ? (
                            <Users className="h-4 w-4" />
                        ) : (
                            <UserRound className="h-4 w-4" />
                        )
                    }
                />
                <SummaryCard
                    label="Overdue"
                    value={String(stats.overdue)}
                    hint="Past their due date"
                    icon={<AlertTriangle className="h-4 w-4" />}
                />
                <SummaryCard
                    label="Unassigned"
                    value={String(stats.unassigned)}
                    hint="Waiting on an owner"
                    icon={<UserRound className="h-4 w-4" />}
                />
                <SummaryCard
                    label="Done this week"
                    value={String(stats.done_week)}
                    hint="Closed in the last 7 days"
                    icon={<CheckCircle2 className="h-4 w-4" />}
                />
            </div>

            {sub === 'everyone' && teamLoad && teamLoad.length > 0 && (
                <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                    <div className="border-b border-border px-4 py-3">
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <Users className="h-4 w-4 text-primary" />
                            Team load
                        </h2>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                            Live work and closes this week per person — spot who
                            is falling behind.
                        </p>
                    </div>
                    <ul className="grid md:grid-cols-2 xl:grid-cols-3">
                        {teamLoad.map((person) => (
                            <li
                                key={person.id}
                                className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border/60 px-4 py-2.5 last:border-0"
                            >
                                <div className="flex min-w-0 items-center gap-2">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10.5px] font-semibold text-muted-foreground uppercase">
                                        {person.name.slice(0, 1)}
                                    </span>
                                    <span className="truncate text-[12.5px] font-medium text-foreground">
                                        {person.name}
                                    </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5 text-[10.5px]">
                                    <span className="rounded-full border border-border bg-muted/60 px-1.5 py-0.5 text-muted-foreground">
                                        {person.open} live
                                    </span>
                                    <span
                                        className={
                                            person.overdue > 0
                                                ? 'rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 font-medium text-destructive'
                                                : 'rounded-full border border-border bg-muted/60 px-1.5 py-0.5 text-muted-foreground'
                                        }
                                    >
                                        {person.overdue} late
                                    </span>
                                    <span className="rounded-full border border-success/30 bg-success/10 px-1.5 py-0.5 text-success">
                                        {person.done_week} done/wk
                                    </span>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
                    <div>
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <ListChecks className="h-4 w-4 text-primary" />
                            {sub === 'done'
                                ? `Closed tasks at ${branchName}`
                                : sub === 'mine'
                                  ? 'Your task queue'
                                  : `Everyone's tasks at ${branchName}`}
                        </h2>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {sub === 'done'
                                ? 'Every task that has been completed or cancelled — evidence only, nothing can change.'
                                : sub === 'everyone'
                                  ? 'Every live task at this branch, by person. Completing a task only acknowledges the work; the linked putaway, count or load still runs its own flow.'
                                  : 'Who was asked to do what. Completing a task only acknowledges the work; the linked putaway, count or load still runs its own flow.'}
                        </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                        {sub === 'done' && done && (
                            <span className="text-[11px] text-muted-foreground">
                                {done.counts.all} closed · {done.counts.done}{' '}
                                done · {done.counts.cancelled} cancelled
                            </span>
                        )}
                        {sub !== 'done' && can.manageTasks && (
                            <Button
                                type="button"
                                size="sm"
                                className="h-8 gap-1.5 text-[11.5px]"
                                onClick={openTask}
                            >
                                <Plus className="h-3.5 w-3.5" />
                                New task
                            </Button>
                        )}
                    </div>
                </div>

                {rows.length === 0 ? (
                    <div className="flex flex-col items-center gap-1.5 px-4 py-12 text-center">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            {sub === 'done' ? (
                                <ScrollText className="h-5 w-5" />
                            ) : (
                                <ListChecks className="h-5 w-5" />
                            )}
                        </span>
                        <p className="text-sm font-medium text-foreground">
                            {sub === 'done'
                                ? 'Nothing has closed yet'
                                : sub === 'mine'
                                  ? 'Your queue is clear'
                                  : 'No live tasks at this branch'}
                        </p>
                        <p className="max-w-[360px] text-[11.5px] text-muted-foreground">
                            {sub === 'done'
                                ? 'Completed and cancelled tasks land here, newest close first.'
                                : sub === 'mine'
                                  ? can.viewEveryoneTasks
                                      ? 'Tasks assigned to you appear here. Check Everyone for work still waiting on an owner.'
                                      : 'Tasks assigned to you appear here.'
                                  : 'Create one, or leaving a receipt putaway as a task adds it here automatically.'}
                        </p>
                        {sub !== 'done' && can.manageTasks && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="mt-1 h-8 text-[11.5px]"
                                onClick={openTask}
                            >
                                Create the first task
                            </Button>
                        )}
                    </div>
                ) : (
                    <>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-[12.5px]">
                                <thead>
                                    <tr className="border-b border-border text-left text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                                        <th className="px-3 py-2 font-semibold">
                                            Task
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Assignee
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Due
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Priority
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Status
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Linked work
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            {sub === 'done'
                                                ? 'Closed'
                                                : 'Actions'}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((task) => (
                                        <tr
                                            key={task.id}
                                            className="border-b border-border/60 last:border-0"
                                        >
                                            <td className="max-w-[260px] px-3 py-2.5">
                                                <p className="truncate font-medium text-foreground">
                                                    {task.title}
                                                </p>
                                                <p className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                                                    <TypeChip
                                                        type={task.type}
                                                        label={task.type_label}
                                                    />
                                                    {task.instructions && (
                                                        <span className="truncate">
                                                            {task.instructions}
                                                        </span>
                                                    )}
                                                </p>
                                            </td>
                                            <td className="px-3 py-2.5 text-foreground">
                                                {task.assignee ?? (
                                                    <span className="text-muted-foreground">
                                                        Unassigned
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                {task.due_label ? (
                                                    <span
                                                        className={
                                                            task.is_overdue
                                                                ? 'font-medium text-destructive'
                                                                : 'text-foreground'
                                                        }
                                                    >
                                                        {task.due_label}
                                                        {task.is_overdue
                                                            ? ' · late'
                                                            : ''}
                                                    </span>
                                                ) : (
                                                    <span className="text-muted-foreground">
                                                        Anytime
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <PriorityChip
                                                    priority={task.priority}
                                                />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <StatusChip
                                                    status={task.status}
                                                />
                                            </td>
                                            <td className="max-w-[190px] px-3 py-2.5">
                                                <LinkedChip
                                                    linked={task.linked}
                                                />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {sub === 'done' ? (
                                                        <span className="text-[10.5px] text-muted-foreground">
                                                            {task.completed_by
                                                                ? `${task.completed_by} · `
                                                                : ''}
                                                            {task.closed_at ??
                                                                '—'}
                                                        </span>
                                                    ) : (
                                                        actionsFor(task)
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <ul className="divide-y divide-border md:hidden">
                            {rows.map((task) => (
                                <li key={task.id} className="px-3 py-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="text-[12.5px] font-semibold text-foreground">
                                                {task.title}
                                            </p>
                                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted-foreground">
                                                <TypeChip
                                                    type={task.type}
                                                    label={task.type_label}
                                                />
                                                <span>
                                                    {task.assignee ??
                                                        'Unassigned'}
                                                </span>
                                                <span>·</span>
                                                <span
                                                    className={
                                                        task.is_overdue
                                                            ? 'text-destructive'
                                                            : ''
                                                    }
                                                >
                                                    {task.due_label
                                                        ? `due ${task.due_label}`
                                                        : 'anytime'}
                                                </span>
                                            </p>
                                        </div>
                                        <StatusChip status={task.status} />
                                    </div>
                                    {task.instructions && (
                                        <p className="mt-1 text-[11px] text-muted-foreground">
                                            {task.instructions}
                                        </p>
                                    )}
                                    {task.linked && (
                                        <a
                                            href={task.linked.open_url}
                                            className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-medium text-primary hover:underline"
                                        >
                                            <Link2 className="h-3 w-3" />
                                            {task.linked.label}
                                        </a>
                                    )}
                                    {sub === 'done' ? (
                                        <p className="mt-1 text-[10.5px] text-muted-foreground">
                                            {task.completed_by
                                                ? `Closed by ${task.completed_by}`
                                                : 'Closed'}
                                            {task.closed_at
                                                ? ` · ${task.closed_at}`
                                                : ''}
                                        </p>
                                    ) : (
                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                            {actionsFor(task)}
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </>
                )}

                {sub === 'done' &&
                    done &&
                    done.counts.all > done.rows.length && (
                        <div className="border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
                            Showing the latest {done.rows.length} of{' '}
                            {done.counts.all} closed task(s) · read-only
                        </div>
                    )}
            </section>

            <Dialog open={taskOpen} onOpenChange={setTaskOpen}>
                <DialogContent className="gap-0 p-0 sm:max-w-[540px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            New task · {branchName}
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            A task records who does the work. Stock only moves
                            when the linked putaway, count or load is posted.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid max-h-[60vh] gap-3 overflow-y-auto px-5 py-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Type">
                                <Select
                                    value={type}
                                    onValueChange={(value) => {
                                        setType(value);
                                        setSourceId('');
                                    }}
                                >
                                    <SelectTrigger className="h-9">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="general">
                                            General
                                        </SelectItem>
                                        <SelectItem value="putaway">
                                            Putaway
                                        </SelectItem>
                                        <SelectItem value="count">
                                            Cycle count
                                        </SelectItem>
                                        <SelectItem value="dispatch">
                                            Dispatch load
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </Field>
                            <Field label="Priority">
                                <Select
                                    value={priority}
                                    onValueChange={setPriority}
                                >
                                    <SelectTrigger className="h-9">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="normal">
                                            Normal
                                        </SelectItem>
                                        <SelectItem value="urgent">
                                            Urgent
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </Field>
                        </div>

                        {type !== 'general' && (
                            <Field label="Linked work">
                                <Select
                                    value={sourceId}
                                    onValueChange={setSourceId}
                                >
                                    <SelectTrigger className="h-9">
                                        <SelectValue
                                            placeholder={
                                                sourceChoices.length === 0
                                                    ? 'Nothing eligible right now'
                                                    : 'Pick the work…'
                                            }
                                        />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {sourceChoices.map((option) => (
                                            <SelectItem
                                                key={option.value}
                                                value={String(option.value)}
                                            >
                                                {option.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </Field>
                        )}

                        <Field label="Title">
                            <Input
                                value={title}
                                maxLength={160}
                                onChange={(event) =>
                                    setTitle(event.target.value)
                                }
                                placeholder="e.g. Put the morning delivery in A1"
                            />
                        </Field>

                        <Field label="Instructions (optional)">
                            <Textarea
                                value={instructions}
                                maxLength={2000}
                                rows={3}
                                onChange={(event) =>
                                    setInstructions(event.target.value)
                                }
                                placeholder="Anything the assignee needs to know."
                            />
                        </Field>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Assignee">
                                <Select
                                    value={assigneeId}
                                    onValueChange={setAssigneeId}
                                >
                                    <SelectTrigger className="h-9">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">
                                            Unassigned
                                        </SelectItem>
                                        {assignees.map((person) => (
                                            <SelectItem
                                                key={person.id}
                                                value={String(person.id)}
                                            >
                                                {person.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </Field>
                            <Field label="Due date">
                                <Input
                                    type="date"
                                    value={dueDate}
                                    onChange={(event) =>
                                        setDueDate(event.target.value)
                                    }
                                />
                            </Field>
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setTaskOpen(false)}
                            disabled={taskSaving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitTask}
                            disabled={taskSaving}
                        >
                            {taskSaving ? 'Creating…' : 'Create task'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={assigning !== null}
                onOpenChange={(open) => !open && setAssigning(null)}
            >
                <DialogContent className="gap-0 p-0 sm:max-w-[440px]">
                    <DialogHeader className="border-b border-border px-5 py-4">
                        <DialogTitle className="text-[15px]">
                            Assign task
                        </DialogTitle>
                        <DialogDescription className="text-[12px]">
                            {assigning?.title} — the assignee is notified in
                            their bell.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="px-5 py-4">
                        <Field label="Assignee">
                            <Select
                                value={newAssignee}
                                onValueChange={setNewAssignee}
                            >
                                <SelectTrigger className="h-9">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">
                                        Unassigned
                                    </SelectItem>
                                    {assignees.map((person) => (
                                        <SelectItem
                                            key={person.id}
                                            value={String(person.id)}
                                        >
                                            {person.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </Field>
                    </div>

                    <DialogFooter className="border-t border-border px-5 py-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setAssigning(null)}
                            disabled={assignSaving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={submitAssign}
                            disabled={assignSaving}
                        >
                            {assignSaving ? 'Saving…' : 'Save assignment'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={completing !== null}
                onOpenChange={(open) => !open && setCompleting(null)}
                title="Complete this task?"
                description={
                    <span className="flex flex-col gap-2">
                        <span>
                            “{completing?.title}” is linked to{' '}
                            {completing?.linked?.label ?? 'other work'}. This
                            only marks the task done — the linked work still
                            needs its own step.
                        </span>
                        {completing?.linked && (
                            <a
                                href={completing.linked.open_url}
                                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-primary hover:underline"
                            >
                                <Link2 className="h-3 w-3" />
                                Open linked work
                            </a>
                        )}
                    </span>
                }
                confirmLabel="Mark done"
                cancelLabel="Not yet"
                tone="default"
                processing={busyId === completing?.id}
                onConfirm={() =>
                    completing &&
                    postStatus(completing, 'complete', () =>
                        setCompleting(null),
                    )
                }
            />

            <ConfirmDialog
                open={cancelling !== null}
                onOpenChange={(open) => !open && setCancelling(null)}
                title="Cancel this task?"
                description={`“${cancelling?.title ?? ''}” will move to the closed list as cancelled. The work it points at is not affected.`}
                confirmLabel="Cancel task"
                cancelLabel="Keep it"
                processing={cancelSaving}
                onConfirm={submitCancel}
            />
        </div>
    );
}

function Field({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    return (
        <label className="grid gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground">
                {label}
            </span>
            {children}
        </label>
    );
}

function TypeChip({ type, label }: { type: string; label: string }) {
    return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted/60 px-1.5 py-0.5 text-[9.5px] font-semibold text-foreground">
            {type === 'count' ? (
                <ClipboardList className="h-3 w-3" />
            ) : type === 'dispatch' ? (
                <Clock className="h-3 w-3" />
            ) : type === 'putaway' ? (
                <Link2 className="h-3 w-3" />
            ) : (
                <ListChecks className="h-3 w-3" />
            )}
            {typeLabels[type] ?? label}
        </span>
    );
}

function PriorityChip({ priority }: { priority: string }) {
    if (priority !== 'urgent') {
        return (
            <span className="text-[11px] text-muted-foreground">Normal</span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-destructive">
            <AlertTriangle className="h-3 w-3" />
            Urgent
        </span>
    );
}

function StatusChip({ status }: { status: string }) {
    return (
        <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone[status] ?? statusTone.open}`}
        >
            {statusLabel[status] ?? status}
        </span>
    );
}

function LinkedChip({ linked }: { linked: TaskLinked | null }) {
    if (!linked) {
        return <span className="text-[11px] text-muted-foreground">—</span>;
    }

    return (
        <a
            href={linked.open_url}
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:border-primary/40 hover:text-primary"
            title={linked.label}
        >
            <Link2 className="h-3 w-3 shrink-0" />
            <span className="truncate">{linked.label}</span>
        </a>
    );
}

function SummaryCard({
    label,
    value,
    hint,
    icon,
}: {
    label: string;
    value: string;
    hint: string;
    icon?: React.ReactNode;
}) {
    return (
        <div className="card-surface p-3.5">
            <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    {label}
                </p>
                {icon && <span className="text-primary">{icon}</span>}
            </div>
            <p className="mt-1.5 truncate text-lg font-semibold text-foreground tabular-nums">
                {value}
            </p>
            <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
    );
}
