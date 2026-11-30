'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Banknote, Plus } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CollexiaStatus,
  InterestMethod,
  LoanStatus,
  formatNad,
  isLoanOverdue,
  isOpenLoanStatus,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { InitialsAvatar } from '@/components/initials-avatar';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/empty-state';
import { MonthFilter, toMonthKey, useMonthOptions, ALL_MONTHS } from '@/components/month-filter';
import { DateRangeFilter, isInRange, type IsoRange } from '@/components/date-range-filter';
import { StatStrip } from '@/components/stat-strip';
import { DataTable } from '@/components/data-table';
import { useCommand } from '@/components/command-provider';
import { useApi } from '@/lib/use-api';
import { formatDate } from '@/lib/format';
import type { LoanRow } from '@/lib/types';

/**
 * Live arrears: an open loan whose next instalment is past due, regardless of
 * whether a repayment has been recorded to flip its stored status yet. The
 * filter, the badge, the strip and the overview all use this one rule.
 */
const isOverdue = (loan: LoanRow): boolean => isLoanOverdue(loan);

/** An open loan that staff still have to do something about. */
const pendingStep = (loan: LoanRow): string | null => {
  if (!isOpenLoanStatus(loan.status)) return null;

  if (!loan.fundsReleased) return 'To disburse';

  if (loan.collexiaStatus === CollexiaStatus.Pending) return 'Load on Collexia';

  return null;
};

const termLabel = (loan: LoanRow): string =>
  loan.interestMethod === InterestMethod.MonthlyRenewal
    ? 'renews monthly'
    : `${loan.termMonths} ${loan.termMonths === 1 ? 'month' : 'months'}`;

const columns: ColumnDef<LoanRow>[] = [
  {
    id: 'borrower',
    header: 'Borrower',
    enableHiding: false,
    accessorFn: (row) => `${row.borrower.firstName} ${row.borrower.lastName}`,
    cell: ({ row, getValue }) => (
      <div className="flex items-center gap-3">
        <InitialsAvatar name={String(getValue())} />
        <div className="min-w-0">
          <Link
            href={`/borrowers/${row.original.borrower.id}`}
            className="font-medium hover:underline"
            onClick={(event) => event.stopPropagation()}
          >
            {String(getValue())}
          </Link>
          <div className="text-xs whitespace-nowrap text-muted-foreground">
            <span className="capitalize">{row.original.type}</span> · {termLabel(row.original)}
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'balance',
    header: 'Balance',
    accessorKey: 'balance',
    meta: { align: 'right' },
    cell: ({ row }) => (
      <>
        <div className="font-medium">{formatNad(row.original.balance)}</div>
        <div className="text-xs whitespace-nowrap text-muted-foreground">
          of {formatNad(row.original.principal)}
        </div>
      </>
    ),
  },
  {
    id: 'due',
    header: 'Next due',
    accessorKey: 'nextDueAt',
    meta: { label: 'Next due' },
    cell: ({ row }) => {
      const loan = row.original;

      if (!isOpenLoanStatus(loan.status) || !loan.nextDueAt) {
        return <span className="text-muted-foreground">—</span>;
      }

      return (
        <>
          <div className="whitespace-nowrap">{formatDate(loan.nextDueAt)}</div>
          {loan.daysLate > 0 ? (
            <div className="text-xs font-medium text-destructive">{loan.daysLate} days late</div>
          ) : null}
        </>
      );
    },
  },
  {
    id: 'disbursed',
    header: 'Disbursed',
    accessorKey: 'disbursedAt',
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {formatDate(row.original.disbursedAt)}
      </span>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    accessorKey: 'status',
    cell: ({ row }) => {
      const step = pendingStep(row.original);

      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge value={isOverdue(row.original) ? LoanStatus.Arrears : row.original.status} />
          {/* Only what still needs doing: a disbursed, loaded loan shows nothing extra. */}
          {step ? (
            <Badge
              variant="outline"
              className="border-amber-300 text-amber-700 dark:border-amber-500/40 dark:text-amber-400"
            >
              {step}
            </Badge>
          ) : null}
        </div>
      );
    },
  },
];

type StatusFilter = 'all' | 'action' | LoanStatus;

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'action', label: 'Needs action' },
  { value: LoanStatus.Active, label: 'Active' },
  { value: LoanStatus.Arrears, label: 'In arrears' },
  { value: LoanStatus.PartlyPaid, label: 'Partly paid' },
  { value: LoanStatus.Settled, label: 'Settled' },
  { value: LoanStatus.WrittenOff, label: 'Written off' },
  { value: LoanStatus.Cancelled, label: 'Cancelled' },
];

const LoansPage = () => {
  const command = useCommand();
  const { data, loading, error } = useApi<LoanRow[]>('/loans');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [range, setRange] = useState<IsoRange>({});

  const { months, latest } = useMonthOptions((data ?? []).map((loan) => loan.disbursedAt));
  const [month, setMonth] = useState<string>('');
  // Default to the most recent month that has data once the data arrives.
  const activeMonth = month || latest;

  const rows = useMemo(
    () =>
      (data ?? []).filter(
        (loan) =>
          (statusFilter === 'all' ||
            (statusFilter === 'action'
              ? pendingStep(loan) !== null
              : statusFilter === LoanStatus.Arrears
                ? isOverdue(loan)
                : loan.status === statusFilter)) &&
          (activeMonth === ALL_MONTHS || toMonthKey(loan.disbursedAt) === activeMonth) &&
          isInRange(loan.disbursedAt, range),
      ),
    [data, statusFilter, activeMonth, range],
  );

  const summary = useMemo(() => {
    // Only open loans owe anything; a written-off loan keeps its balance on record.
    const openLoans = rows.filter((loan) => isOpenLoanStatus(loan.status));
    const overdue = rows.filter(isOverdue);

    return {
      book: openLoans.reduce((sum, loan) => sum + loan.balance, 0),
      open: openLoans.length,
      arrears: overdue.length,
      arrearsValue: overdue.reduce((sum, loan) => sum + loan.balance, 0),
      action: rows.filter((loan) => pendingStep(loan) !== null).length,
    };
  }, [rows]);

  const filtered = rows.length !== (data ?? []).length;
  // Widened so the Select is not typed to a single literal.
  const statusValue: string = statusFilter;

  return (
    <div>
      <PageHeader
        title="Loans"
        description="Every loan on the book, with what is owed and what needs doing."
        action={
          <Button onClick={() => command.openNewLoan()}>
            <Plus />
            New loan
          </Button>
        }
      />

      {loading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          initiallyHidden={['disbursed']}
          searchPlaceholder="Search borrowers…"
          onRowClick={(loan) => command.openLoanQuickView(loan.id)}
          emptyState={
            (data ?? []).length === 0 ? (
              <EmptyState
                icon={Banknote}
                title="No loans yet"
                description="Disburse a loan to an existing borrower, or approve an application to create one."
                action={
                  <Button size="sm" onClick={() => command.openNewLoan()}>
                    <Plus /> New loan
                  </Button>
                }
              />
            ) : undefined
          }
          summary={
            <StatStrip
              items={[
                {
                  label: 'Outstanding',
                  value: formatNad(summary.book),
                  hint: filtered
                    ? `${rows.length} of ${(data ?? []).length} loans shown`
                    : undefined,
                },
                { label: 'Open loans', value: String(summary.open) },
                {
                  label: 'In arrears',
                  value: String(summary.arrears),
                  hint: summary.arrears > 0 ? formatNad(summary.arrearsValue) : 'None overdue',
                  tone: summary.arrears > 0 ? 'red' : 'default',
                },
                {
                  label: 'Needs action',
                  value: String(summary.action),
                  hint: summary.action > 0 ? 'To disburse or load on Collexia' : 'All up to date',
                  tone: summary.action > 0 ? 'amber' : 'default',
                },
              ]}
            />
          }
          toolbar={
            <>
              <Select
                value={statusValue}
                onValueChange={(value) =>
                  setStatusFilter(STATUS_OPTIONS.find((o) => o.value === value)?.value ?? 'all')
                }
              >
                <SelectTrigger size="sm" className="h-9 w-40">
                  <SelectValue>
                    {STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <MonthFilter months={months} value={activeMonth} onChange={setMonth} />
              <DateRangeFilter value={range} onChange={setRange} />
            </>
          }
        />
      )}
    </div>
  );
};

export default LoansPage;
