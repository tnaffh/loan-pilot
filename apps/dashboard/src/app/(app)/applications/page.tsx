'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Inbox, MoreHorizontal, Plus, Search, XCircle } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { AffordabilityResult, ApplicationStatus, formatNad } from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { StatStrip } from '@/components/stat-strip';
import { EmptyState } from '@/components/empty-state';
import { DecisionConfirmDialog } from '@/components/applications/approve-confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InitialsAvatar } from '@/components/initials-avatar';
import { DataTable } from '@/components/data-table';
import { MonthFilter, toMonthKey, useMonthOptions, ALL_MONTHS } from '@/components/month-filter';
import { useCommand } from '@/components/command-provider';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';
import { bumpRevalidation } from '@/lib/revalidate';
import { formatDate } from '@/lib/format';
import type { ApplicationRow } from '@/lib/types';

const COLUMNS: { status: ApplicationStatus; label: string }[] = [
  { status: ApplicationStatus.Pending, label: 'Pending' },
  { status: ApplicationStatus.Review, label: 'Review' },
  { status: ApplicationStatus.Approved, label: 'Approved' },
  { status: ApplicationStatus.Declined, label: 'Declined' },
];

const isOpen = (status: ApplicationStatus): boolean =>
  status === ApplicationStatus.Pending || status === ApplicationStatus.Review;

const AFFORDABILITY: Record<string, { label: string; dot: string }> = {
  [AffordabilityResult.Pass]: { label: 'Affordable', dot: 'bg-emerald-500' },
  [AffordabilityResult.Review]: { label: 'Check affordability', dot: 'bg-amber-500' },
  [AffordabilityResult.Fail]: { label: 'Not affordable', dot: 'bg-red-500' },
};

/** The affordability outcome as plain words with a colour dot (not colour alone). */
const Affordability = ({ value }: { value: string }) => {
  const meta = AFFORDABILITY[value];

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`size-2 rounded-full ${meta?.dot ?? 'bg-muted-foreground'}`} />
      {meta?.label ?? value}
    </span>
  );
};

/**
 * Cards a board column shows before "Show more". The decided columns hold the
 * whole history, so without a cap the page grows with every application ever
 * submitted; the full list is a page-sized table on the Table tab.
 */
const BOARD_PAGE = 12;

const ApplicationsPage = () => {
  const { token } = useAuth();
  const command = useCommand();
  const { data, loading, error } = useApi<ApplicationRow[]>('/applications');
  const [movingId, setMovingId] = useState<string | null>(null);
  // Approving or declining from the board asks first; moving to review does not.
  const [deciding, setDeciding] = useState<{
    app: ApplicationRow;
    decision: 'approve' | 'decline';
  } | null>(null);
  // How many cards each board column has been expanded to (default BOARD_PAGE).
  const [expanded, setExpanded] = useState<Partial<Record<ApplicationStatus, number>>>({});
  const shownCount = (status: ApplicationStatus): number => expanded[status] ?? BOARD_PAGE;
  const showMore = (status: ApplicationStatus) =>
    setExpanded((current) => ({ ...current, [status]: shownCount(status) + BOARD_PAGE }));

  const { months, latest } = useMonthOptions((data ?? []).map((row) => row.submittedAt));
  const [month, setMonth] = useState<string>('');
  const activeMonth = month || latest;

  const tableRows = useMemo(
    () =>
      (data ?? []).filter(
        (row) => activeMonth === ALL_MONTHS || toMonthKey(row.submittedAt) === activeMonth,
      ),
    [data, activeMonth],
  );

  const summary = useMemo(() => {
    const all = data ?? [];
    const pending = all.filter((a) => a.status === ApplicationStatus.Pending).length;
    const review = all.filter((a) => a.status === ApplicationStatus.Review).length;
    const approved = all.filter((a) => a.status === ApplicationStatus.Approved).length;
    const declined = all.filter((a) => a.status === ApplicationStatus.Declined).length;
    const decided = approved + declined;
    const rate = decided ? Math.round((approved / decided) * 100) : 0;
    // What a decision is still owed on — not every amount ever asked for.
    const requested = all.filter((a) => isOpen(a.status)).reduce((sum, a) => sum + a.amount, 0);

    return { pending, review, rate, decided, requested };
  }, [data]);

  const move = async (id: string, status: ApplicationStatus) => {
    setMovingId(id);

    try {
      await apiFetch(`/applications/${id}/status`, { method: 'PATCH', body: { status }, token });
      toast.success(
        status === ApplicationStatus.Approved
          ? 'Approved & loan disbursed'
          : status === ApplicationStatus.Declined
            ? 'Application declined'
            : 'Moved to review',
      );
      bumpRevalidation();
    } catch (moveError) {
      toast.error(moveError instanceof ApiError ? moveError.message : 'Something went wrong');
    } finally {
      setMovingId(null);
      setDeciding(null);
    }
  };

  const byStatus = useMemo(() => {
    const groups: Record<ApplicationStatus, ApplicationRow[]> = {
      [ApplicationStatus.Pending]: [],
      [ApplicationStatus.Review]: [],
      [ApplicationStatus.Approved]: [],
      [ApplicationStatus.Declined]: [],
    };

    for (const row of data ?? []) groups[row.status]?.push(row);

    return groups;
  }, [data]);

  const columns = useMemo<ColumnDef<ApplicationRow>[]>(
    () => [
      {
        id: 'applicant',
        header: 'Applicant',
        enableHiding: false,
        accessorFn: (row) => `${row.firstName} ${row.lastName}`,
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <InitialsAvatar name={`${row.original.firstName} ${row.original.lastName}`} />
            <div className="min-w-0">
              <div className="font-medium">
                {row.original.firstName} {row.original.lastName}
              </div>
              <div className="text-xs whitespace-nowrap text-muted-foreground">
                Applied {formatDate(row.original.submittedAt)}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: 'amount',
        header: 'Amount',
        accessorKey: 'amount',
        meta: { align: 'right' },
        cell: ({ row }) => (
          <>
            <div className="font-medium">{formatNad(row.original.amount)}</div>
            <div className="text-xs text-muted-foreground capitalize">{row.original.type}</div>
          </>
        ),
      },
      {
        id: 'affordability',
        header: 'Affordability',
        accessorKey: 'affordability',
        cell: ({ row }) => <Affordability value={row.original.affordability} />,
      },
      {
        id: 'status',
        header: 'Status',
        accessorKey: 'status',
        cell: ({ row }) => <StatusBadge value={row.original.status} />,
      },
    ],
    [],
  );

  return (
    <div>
      <PageHeader
        title="Applications"
        description="Review each application and decide: approving one disburses the loan."
        action={
          <Button onClick={() => command.openNewApplication()}>
            <Plus />
            New application
          </Button>
        }
      />

      {loading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : (
        <Tabs defaultValue="board">
          <StatStrip
            items={[
              {
                label: 'Pending',
                value: String(summary.pending),
                hint: 'Not yet looked at',
                tone: summary.pending > 0 ? 'amber' : 'default',
              },
              { label: 'In review', value: String(summary.review), hint: 'Being assessed' },
              {
                label: 'Awaiting decision',
                value: formatNad(summary.requested),
                hint: 'Requested across open applications',
              },
              {
                label: 'Approval rate',
                value: summary.decided ? `${summary.rate}%` : '—',
                hint: `${summary.decided} decided`,
              },
            ]}
          />

          <TabsList className="mt-5">
            <TabsTrigger value="board">Board</TabsTrigger>
            <TabsTrigger value="table">Table</TabsTrigger>
          </TabsList>

          <TabsContent value="board" className="mt-3">
            {(data ?? []).length === 0 ? (
              <div className="rounded-lg border bg-card">
                <EmptyState
                  icon={Inbox}
                  title="No applications yet"
                  description="Applications from your website land here. You can also capture one for a walk-in client."
                  action={
                    <Button size="sm" onClick={() => command.openNewApplication()}>
                      <Plus /> New application
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {COLUMNS.map((column) => {
                  const cards = byStatus[column.status];
                  const shown = cards.slice(0, shownCount(column.status));
                  const remaining = cards.length - shown.length;

                  return (
                    <section key={column.status} className="rounded-lg bg-muted/50 p-2">
                      <h2 className="flex items-center gap-2 px-2 py-1.5 text-sm font-medium">
                        {column.label}
                        <span className="text-xs font-normal text-muted-foreground tabular-nums">
                          {cards.length}
                        </span>
                      </h2>
                      {/* Each column scrolls on its own so a long history never stretches the page. */}
                      <div className="max-h-[70vh] space-y-2 overflow-y-auto">
                        {shown.map((app) => (
                          <div
                            key={app.id}
                            className="rounded-md border bg-card transition-colors focus-within:border-ring hover:border-ring"
                          >
                            <button
                              type="button"
                              onClick={() => command.openReview(app.id)}
                              className="block w-full rounded-md p-3 text-left outline-none"
                            >
                              <div className="truncate text-sm font-medium">
                                {app.firstName} {app.lastName}
                              </div>
                              <div className="mt-0.5 text-sm text-muted-foreground">
                                <span className="font-medium text-foreground tabular-nums">
                                  {formatNad(app.amount)}
                                </span>{' '}
                                · <span className="capitalize">{app.type}</span>
                              </div>
                              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                <Affordability value={app.affordability} />
                                <span className="whitespace-nowrap">
                                  {formatDate(app.submittedAt)}
                                </span>
                              </div>
                            </button>
                            {isOpen(app.status) ? (
                              <div className="flex items-center gap-1.5 border-t px-3 py-2">
                                <Button
                                  size="sm"
                                  className="h-7 flex-1"
                                  disabled={movingId === app.id}
                                  onClick={() => command.openReview(app.id)}
                                >
                                  Review
                                </Button>
                                <DropdownMenu>
                                  <DropdownMenuTrigger
                                    render={
                                      <Button
                                        size="icon-sm"
                                        variant="outline"
                                        className="size-7"
                                        aria-label={`Decide ${app.firstName} ${app.lastName}'s application`}
                                        disabled={movingId === app.id}
                                      >
                                        <MoreHorizontal />
                                      </Button>
                                    }
                                  />
                                  <DropdownMenuContent align="end" className="w-48">
                                    <DropdownMenuGroup>
                                      <DropdownMenuItem
                                        onClick={() => setDeciding({ app, decision: 'approve' })}
                                      >
                                        <CheckCircle2 /> Approve &amp; disburse
                                      </DropdownMenuItem>
                                      {app.status === ApplicationStatus.Pending ? (
                                        <DropdownMenuItem
                                          onClick={() => move(app.id, ApplicationStatus.Review)}
                                        >
                                          <Search /> Move to review
                                        </DropdownMenuItem>
                                      ) : null}
                                      <DropdownMenuItem
                                        variant="destructive"
                                        onClick={() => setDeciding({ app, decision: 'decline' })}
                                      >
                                        <XCircle /> Decline
                                      </DropdownMenuItem>
                                    </DropdownMenuGroup>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            ) : null}
                          </div>
                        ))}
                        {remaining > 0 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full text-muted-foreground"
                            onClick={() => showMore(column.status)}
                          >
                            Show {Math.min(BOARD_PAGE, remaining)} more ({remaining} remaining)
                          </Button>
                        ) : null}
                        {cards.length === 0 ? (
                          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                            Nothing here
                          </p>
                        ) : null}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="table" className="mt-3">
            <DataTable
              columns={columns}
              data={tableRows}
              searchPlaceholder="Search applicants…"
              onRowClick={(application) => command.openReview(application.id)}
              toolbar={<MonthFilter months={months} value={activeMonth} onChange={setMonth} />}
            />
          </TabsContent>
        </Tabs>
      )}

      <DecisionConfirmDialog
        target={
          deciding
            ? {
                name: `${deciding.app.firstName} ${deciding.app.lastName}`,
                amount: formatNad(deciding.app.amount),
                decision: deciding.decision,
              }
            : null
        }
        busy={movingId !== null}
        onConfirm={() =>
          deciding
            ? move(
                deciding.app.id,
                deciding.decision === 'approve'
                  ? ApplicationStatus.Approved
                  : ApplicationStatus.Declined,
              )
            : undefined
        }
        onCancel={() => setDeciding(null)}
      />
    </div>
  );
};

export default ApplicationsPage;
