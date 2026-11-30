'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle, Download, Inbox } from 'lucide-react';
import {
  CollexiaStatus,
  LoanStatus,
  TenantStatus,
  can,
  formatNad,
  fromCents,
  type TenantRow,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/status-badge';
import { InitialsAvatar } from '@/components/initials-avatar';
import { CashFlowChart } from '@/components/charts/cash-flow-chart';
import { UpcomingChart, type UpcomingWeek } from '@/components/charts/upcoming-chart';
import { Breakdown, type BreakdownRow } from '@/components/overview/breakdown';
import { KpiTile } from '@/components/overview/kpi-tile';
import { BorrowerHome } from '@/components/borrower/home';
import { useCommand } from '@/components/command-provider';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';
import { downloadCsv } from '@/lib/csv';
import { useTenantBranding } from '@/lib/tenant-theme';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  ApplicationRow,
  LenderSeries,
  LoanRow,
  MonthlyPoint,
  OverviewStats,
} from '@/lib/types';

type LenderStats = Extract<OverviewStats, { kind: 'lender' }>;

interface AgeingBucket {
  key: string;
  label: string;
  loans: number;
  balance: number;
}

interface LenderPortfolio {
  ageing: AgeingBucket[];
  upcoming: UpcomingWeek[];
}

const greeting = (): string => {
  const hour = new Date().getHours();

  if (hour < 12) return 'Good morning';

  if (hour < 18) return 'Good afternoon';

  return 'Good evening';
};

const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

// Ordered by severity: the later the band, the darker and redder.
const AGEING_TONES: Record<string, string> = {
  current: 'bg-emerald-500',
  '1-30': 'bg-amber-400',
  '31-60': 'bg-orange-500',
  '61-90': 'bg-red-500',
  '90+': 'bg-red-800 dark:bg-red-700',
};

const STATUS_ROWS: { status: string; label: string; tone: string }[] = [
  { status: LoanStatus.Active, label: 'Active', tone: 'bg-emerald-500' },
  { status: LoanStatus.PartlyPaid, label: 'Partly paid', tone: 'bg-amber-400' },
  { status: LoanStatus.Arrears, label: 'In arrears', tone: 'bg-red-500' },
  { status: LoanStatus.Settled, label: 'Settled', tone: 'bg-slate-400' },
  { status: LoanStatus.WrittenOff, label: 'Written off', tone: 'bg-slate-700 dark:bg-slate-500' },
  { status: LoanStatus.Cancelled, label: 'Cancelled', tone: 'bg-slate-300 dark:bg-slate-600' },
];

const RANGES = [
  { id: '6m', label: '6 months', months: 6 },
  { id: '12m', label: '12 months', months: 12 },
  { id: 'all', label: 'All', months: Number.POSITIVE_INFINITY },
] as const;

type RangeId = (typeof RANGES)[number]['id'];

/** Whole days since a date; 0 when it is today, in the future or unknown. */
const daysPast = (iso: string | null): number =>
  iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : 0;

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * A continuous run of months ending this month, with quiet months as zeros —
 * the API only returns months that had activity, and a time axis with gaps
 * misreads as steady trading.
 */
const fillMonths = (points: MonthlyPoint[], months: number): MonthlyPoint[] => {
  const byMonth = new Map(points.map((point) => [point.month, point]));
  const now = new Date();
  const first = points[0]?.month;
  const span = Number.isFinite(months)
    ? months
    : first
      ? (now.getFullYear() - Number(first.slice(0, 4))) * 12 +
        (now.getMonth() + 1 - Number(first.slice(5, 7))) +
        1
      : 0;

  return Array.from({ length: Math.max(0, span) }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (span - 1 - index), 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

    return (
      byMonth.get(key) ?? {
        month: key,
        label: `${MONTH_NAMES[date.getMonth()] ?? ''} ${date.getFullYear()}`,
        disbursed: 0,
        collected: 0,
        expenses: 0,
      }
    );
  });
};

const KpiSkeletons = () => (
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    {[0, 1, 2, 3].map((index) => (
      <Skeleton key={index} className="h-[112px] w-full rounded-xl" />
    ))}
  </div>
);

/** A row in a compact "figure: amount" list. */
const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className={cn('tabular-nums', strong ? 'font-semibold' : 'font-medium')}>{value}</dd>
  </div>
);

const SETUP_STEPS = [
  {
    href: '/settings?section=business',
    title: 'Add your business details',
    body: 'Licence number, address and contacts appear on agreements and your website.',
  },
  {
    href: '/settings?section=plans',
    title: 'Check your rates and fees',
    body: 'A standard 30% plan is ready. Adjust it or add your own.',
  },
  {
    href: '/settings?section=website',
    title: 'Choose your website design',
    body: 'Your public site is already live. Pick a look and share the link.',
  },
  {
    href: '/users',
    title: 'Invite your team',
    body: 'Give colleagues their own sign-in and decide what each can do.',
  },
];

/** Shown while a lender has no clients and no loans: where to begin. */
const GettingStarted = () => (
  <Card>
    <CardHeader>
      <CardTitle>Get set up</CardTitle>
      <CardDescription>
        Four things to do before your first application. Each takes a few minutes.
      </CardDescription>
    </CardHeader>
    <CardContent className="grid gap-3 sm:grid-cols-2">
      {SETUP_STEPS.map((step, index) => (
        <Link
          key={step.href}
          href={step.href}
          className="group flex gap-3 rounded-lg border p-4 transition-colors hover:border-foreground/25 hover:bg-muted/30"
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
            {index + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1 text-sm font-medium">
              {step.title}
              <ArrowRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
            </span>
            <span className="mt-0.5 block text-sm text-muted-foreground">{step.body}</span>
          </span>
        </Link>
      ))}
    </CardContent>
  </Card>
);

type AttentionTab = 'overdue' | 'payout' | 'collexia';

const LenderOverview = ({ stats }: { stats: LenderStats }) => {
  const command = useCommand();
  const { user } = useAuth();
  const finance = Boolean(user && can(user, 'finance:read'));
  const charts = Boolean(user && can(user, 'reports:read'));
  const branding = useTenantBranding();
  const { data: loans } = useApi<LoanRow[]>('/loans');
  const { data: applications } = useApi<ApplicationRow[]>('/applications');
  const { data: series } = useApi<LenderSeries>(charts ? '/stats/series' : null);
  const { data: portfolio } = useApi<LenderPortfolio>(charts ? '/stats/portfolio' : null);
  const [range, setRange] = useState<RangeId>('12m');
  const [tab, setTab] = useState<AttentionTab | null>(null);

  const firstName = user?.name.split(' ')[0] ?? 'there';

  const isOpen = (loan: LoanRow): boolean =>
    loan.status === LoanStatus.Active ||
    loan.status === LoanStatus.Arrears ||
    loan.status === LoanStatus.PartlyPaid;

  const attention = useMemo(() => {
    const open = (loans ?? []).filter(isOpen);

    return {
      // The same rule the arrears figure uses: money owing and a due date in
      // the past, whatever status is stored on the loan.
      overdue: open
        .filter((loan) => loan.balance > 0 && daysPast(loan.nextDueAt) > 0)
        .sort((a, b) => daysPast(b.nextDueAt) - daysPast(a.nextDueAt)),
      // Approved but the money has not gone out yet.
      payout: open.filter((loan) => !loan.fundsReleased),
      // Paid out but not yet loaded for debit-order collection.
      collexia: open.filter(
        (loan) => loan.fundsReleased && loan.collexiaStatus === CollexiaStatus.Pending,
      ),
    };
  }, [loans]);

  const tabs: { id: AttentionTab; label: string; empty: string }[] = [
    { id: 'overdue', label: 'Overdue', empty: 'No loans are overdue.' },
    { id: 'payout', label: 'To pay out', empty: 'Every approved loan has been paid out.' },
    { id: 'collexia', label: 'To load on Collexia', empty: 'Nothing is waiting to be loaded.' },
  ];
  // Open on the first list that has something in it.
  const activeTab = tab ?? tabs.find((entry) => attention[entry.id].length > 0)?.id ?? 'overdue';
  const activeList = attention[activeTab];

  const monthly = useMemo(() => {
    const all = series?.monthly ?? [];

    if (all.length === 0) {
      return [];
    }

    return fillMonths(all, RANGES.find((entry) => entry.id === range)?.months ?? 12);
  }, [series, range]);

  const thisMonthKey = new Date().toISOString().slice(0, 7);
  const allMonths = series?.monthly ?? [];
  const thisMonth = allMonths.find((point) => point.month === thisMonthKey);
  const lastMonth = allMonths.filter((point) => point.month < thisMonthKey).at(-1);
  const collectedNow = thisMonth?.collected ?? 0;
  const collectedBefore = lastMonth?.collected ?? 0;
  const collectedDelta =
    collectedBefore > 0
      ? Math.round(((collectedNow - collectedBefore) / collectedBefore) * 100)
      : null;

  const arrearsShare =
    stats.bookValue > 0 ? Math.round((stats.arrearsValue / stats.bookValue) * 100) : 0;
  const dueThisWeek = portfolio?.upcoming[0];
  const upcomingTotal = (portfolio?.upcoming ?? []).reduce((sum, week) => sum + week.amount, 0);

  const ageingRows: BreakdownRow[] = (portfolio?.ageing ?? []).map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    value: bucket.balance,
    display: formatNad(bucket.balance),
    note: bucket.loans > 0 ? plural(bucket.loans, 'loan') : undefined,
    tone: AGEING_TONES[bucket.key] ?? 'bg-slate-400',
  }));

  const statusRows: BreakdownRow[] = STATUS_ROWS.map((row) => {
    const count = series?.statusMix.find((entry) => entry.status === row.status)?.count ?? 0;

    return {
      key: row.status,
      label: row.label,
      value: count,
      display: String(count),
      tone: row.tone,
    };
  }).filter((row) => row.value > 0 || row.key === LoanStatus.Active);

  const latestApplications = (applications ?? []).slice(0, 5);
  const isNew = stats.borrowers === 0 && stats.activeLoans === 0;

  const exportLoanBook = () => {
    const rows = (loans ?? []).map((loan) => [
      `${loan.borrower.firstName} ${loan.borrower.lastName}`,
      loan.type,
      fromCents(loan.principal),
      fromCents(loan.balance),
      fromCents(loan.instalment),
      loan.termMonths,
      `${loan.instalmentsPaid}/${loan.instalmentsTotal}`,
      loan.status,
      loan.disbursedAt ? formatDate(loan.disbursedAt) : '',
      loan.nextDueAt ? formatDate(loan.nextDueAt) : '',
      loan.daysLate,
    ]);

    downloadCsv(
      `loan-book-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Borrower',
        'Type',
        'Principal (N$)',
        'Balance (N$)',
        'Instalment (N$)',
        'Term (months)',
        'Instalments paid',
        'Status',
        'Disbursed',
        'Next due',
        'Days late',
      ],
      rows,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {branding?.name ?? 'Your book'} on {formatDate(new Date().toISOString())}.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportLoanBook} disabled={!loans?.length}>
            <Download />
            Export loan book
          </Button>
          {stats.pendingApplications > 0 ? (
            <Button nativeButton={false} render={<Link href="/applications" />}>
              <Inbox />
              Review {plural(stats.pendingApplications, 'application')}
            </Button>
          ) : null}
        </div>
      </div>

      {isNew ? <GettingStarted /> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label="Loan book"
          value={formatNad(stats.bookValue)}
          hint={`${plural(stats.activeLoans, 'open loan')} · ${plural(stats.borrowers, 'client')}`}
          href="/loans"
        />
        <KpiTile
          label="In arrears"
          value={formatNad(stats.arrearsValue)}
          tone={stats.arrearsValue > 0 ? 'bad' : 'default'}
          hint={
            stats.arrearsLoans > 0
              ? `${plural(stats.arrearsLoans, 'loan')} · ${arrearsShare}% of the book`
              : 'Nothing overdue'
          }
          href="/loans"
        />
        {finance ? (
          <KpiTile
            label="Collected this month"
            value={formatNad(collectedNow)}
            delta={
              collectedDelta === null
                ? undefined
                : {
                    text: `${Math.abs(collectedDelta)}%`,
                    direction: collectedDelta >= 0 ? 'up' : 'down',
                    good: collectedDelta >= 0,
                  }
            }
            hint={
              collectedDelta === null
                ? 'No collections last month to compare'
                : `vs ${lastMonth?.label ?? 'last month'}`
            }
          />
        ) : (
          <KpiTile
            label="Due this week"
            value={formatNad(dueThisWeek?.amount ?? 0)}
            hint={plural(dueThisWeek?.instalments ?? 0, 'instalment')}
          />
        )}
        <KpiTile
          label="Applications waiting"
          value={String(stats.pendingApplications)}
          hint={stats.pendingApplications > 0 ? 'Need a decision' : 'All decided'}
          href="/applications"
        />
      </div>

      {finance ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Cash flow</CardTitle>
              <CardDescription>
                Repayments collected against loans paid out, by month
              </CardDescription>
              <CardAction>
                <div
                  role="group"
                  aria-label="Period"
                  className="inline-flex rounded-md border p-0.5 text-xs"
                >
                  {RANGES.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      aria-pressed={range === entry.id}
                      onClick={() => setRange(entry.id)}
                      className={cn(
                        'rounded px-2.5 py-1 font-medium transition-colors',
                        range === entry.id
                          ? 'bg-muted text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
              </CardAction>
            </CardHeader>
            <CardContent>
              {!series ? (
                <Skeleton className="h-[260px] w-full" />
              ) : monthly.length === 0 ? (
                <p className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
                  Cash flow appears once a loan has been paid out.
                </p>
              ) : (
                <CashFlowChart data={monthly} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Cash position</CardTitle>
              <CardDescription>Since your records began</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-xs text-muted-foreground">Available to lend</div>
              <div
                className={cn(
                  'mt-1 text-[28px] leading-none font-semibold tracking-tight tabular-nums',
                  (stats.availableBalance ?? 0) < 0 && 'text-red-600 dark:text-red-400',
                )}
              >
                {formatNad(stats.availableBalance ?? 0)}
              </div>
              <dl className="mt-4 divide-y border-t">
                <Line label="Collected" value={formatNad(stats.collected ?? 0)} />
                <Line label="Paid out" value={formatNad(stats.disbursed ?? 0)} />
                <Line label="Operating costs" value={formatNad(stats.expenses ?? 0)} />
                <Line
                  label="Net cash from lending"
                  value={formatNad(stats.netProfit ?? 0)}
                  strong
                />
                <Line label="Capital invested" value={formatNad(stats.invested ?? 0)} />
                <Line label="Owner drawings" value={formatNad(stats.drawings ?? 0)} />
              </dl>
              <Link
                href="/expenses"
                className="mt-3 inline-flex items-center gap-1 text-sm font-medium hover:underline"
              >
                Open Finance <ArrowRight className="size-3.5" />
              </Link>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {charts ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Arrears ageing</CardTitle>
              <CardDescription>Outstanding balance by how late it is</CardDescription>
            </CardHeader>
            <CardContent>
              {portfolio ? (
                <Breakdown rows={ageingRows} empty="No open loans yet." />
              ) : (
                <Skeleton className="h-[190px] w-full" />
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Coming in</CardTitle>
              <CardDescription>
                {portfolio
                  ? `${formatNad(upcomingTotal)} due over the next 8 weeks`
                  : 'Instalments due over the next 8 weeks'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!portfolio ? (
                <Skeleton className="h-[190px] w-full" />
              ) : upcomingTotal === 0 ? (
                <p className="flex h-[190px] items-center justify-center text-sm text-muted-foreground">
                  No instalments fall due in the next 8 weeks.
                </p>
              ) : (
                <UpcomingChart data={portfolio.upcoming} />
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Loans by status</CardTitle>
              <CardDescription>Every loan you have written</CardDescription>
            </CardHeader>
            <CardContent>
              {series ? (
                <Breakdown rows={statusRows} empty="No loans yet." />
              ) : (
                <Skeleton className="h-[190px] w-full" />
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Needs your attention</CardTitle>
            <CardDescription>Loans waiting on you</CardDescription>
          </CardHeader>
          <CardContent>
            <div role="tablist" className="flex gap-1 border-b">
              {tabs.map((entry) => {
                const count = attention[entry.id].length;
                const selected = entry.id === activeTab;

                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setTab(entry.id)}
                    className={cn(
                      '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors',
                      selected
                        ? 'border-foreground font-medium text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {entry.label}
                    <span
                      className={cn(
                        'rounded-full px-1.5 text-xs tabular-nums',
                        count > 0 ? 'bg-muted text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            {!loans ? (
              <Skeleton className="mt-3 h-40 w-full" />
            ) : activeList.length === 0 ? (
              <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-emerald-600" />
                {tabs.find((entry) => entry.id === activeTab)?.empty}
              </p>
            ) : (
              <ul className="divide-y">
                {activeList.slice(0, 6).map((loan) => (
                  <li key={loan.id}>
                    <button
                      type="button"
                      onClick={() => command.openLoanQuickView(loan.id)}
                      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-muted/60"
                    >
                      <InitialsAvatar
                        name={`${loan.borrower.firstName} ${loan.borrower.lastName}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {loan.borrower.firstName} {loan.borrower.lastName}
                        </span>
                        <span className="block text-xs text-muted-foreground capitalize">
                          {loan.type} loan
                          {activeTab === 'overdue' ? (
                            <span className="text-red-600 normal-case dark:text-red-400">
                              {' '}
                              · {plural(daysPast(loan.nextDueAt), 'day')} late
                            </span>
                          ) : loan.nextDueAt ? (
                            <span className="normal-case"> · due {formatDate(loan.nextDueAt)}</span>
                          ) : null}
                        </span>
                      </span>
                      <span className="text-sm font-medium tabular-nums">
                        {formatNad(activeTab === 'payout' ? loan.principal : loan.balance)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {activeList.length > 6 ? (
              <Link
                href="/loans"
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium hover:underline"
              >
                See all {activeList.length} <ArrowRight className="size-3.5" />
              </Link>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Latest applications</CardTitle>
            <CardAction>
              <Link href="/applications" className="text-sm font-medium hover:underline">
                View all
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {!applications ? (
              <Skeleton className="h-40 w-full" />
            ) : latestApplications.length === 0 ? (
              <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Circle className="size-4" />
                No applications yet. Share your website to receive some.
              </p>
            ) : (
              <ul className="divide-y">
                {latestApplications.map((application) => (
                  <li key={application.id}>
                    <button
                      type="button"
                      onClick={() => command.openReview(application.id)}
                      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-muted/60"
                    >
                      <InitialsAvatar name={`${application.firstName} ${application.lastName}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {application.firstName} {application.lastName}
                        </span>
                        <span className="block text-xs text-muted-foreground capitalize">
                          {application.type} · {formatNad(application.amount)}
                        </span>
                      </span>
                      <StatusBadge value={application.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

const PlatformOverview = ({ stats }: { stats: Extract<OverviewStats, { kind: 'platform' }> }) => {
  const { data: tenants } = useApi<TenantRow[]>('/platform/tenants');
  const trial = (tenants ?? []).filter((tenant) => tenant.status === TenantStatus.Trial).length;
  const invited = (tenants ?? []).filter((tenant) => tenant.admin?.status === 'invited').length;
  const byBook = [...(tenants ?? [])].sort((a, b) => b.bookValue - a.bookValue);
  const bookRows: BreakdownRow[] = byBook.slice(0, 6).map((tenant, index) => ({
    key: tenant.id,
    label: tenant.name,
    value: tenant.bookValue,
    display: formatNad(tenant.bookValue),
    note: `${tenant.openLoans} open`,
    // One hue, darkest for the largest book: magnitude, not identity.
    tone:
      ['bg-blue-700', 'bg-blue-600', 'bg-blue-500', 'bg-blue-400', 'bg-blue-300', 'bg-blue-200'][
        index
      ] ?? 'bg-blue-200',
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Platform overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every lender on LoanPilot on {formatDate(new Date().toISOString())}.
          </p>
        </div>
        <Button nativeButton={false} render={<Link href="/tenants" />}>
          Manage lenders
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label="Lenders"
          value={String(stats.tenants)}
          hint={`${stats.activeTenants} active${trial > 0 ? ` · ${trial} on trial` : ''}`}
          href="/tenants"
        />
        <KpiTile
          label="Combined loan book"
          value={formatNad(stats.totalBookValue)}
          hint="Outstanding balances"
        />
        <KpiTile label="Clients" value={String(stats.totalBorrowers)} hint="Across all lenders" />
        <KpiTile
          label="Invitations pending"
          value={String(invited)}
          hint={invited > 0 ? 'Administrators yet to sign in' : 'Every lender has signed in'}
          href="/tenants"
        />
      </div>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Loan book by lender</CardTitle>
          <CardDescription>Outstanding balances, largest first</CardDescription>
        </CardHeader>
        <CardContent>
          {tenants ? (
            <Breakdown rows={bookRows} empty="No lender has an open loan yet." />
          ) : (
            <Skeleton className="h-40 w-full" />
          )}
        </CardContent>
      </Card>
    </div>
  );
};

const OverviewPage = () => {
  const { user } = useAuth();
  const { data, loading, error } = useApi<OverviewStats>('/stats/overview');

  if (user && user.role === 'borrower') {
    return <BorrowerHome />;
  }

  if (loading || !data) {
    return error ? <p className="text-sm text-destructive">{error}</p> : <KpiSkeletons />;
  }

  if (data.kind === 'lender') {
    return <LenderOverview stats={data} />;
  }

  if (data.kind === 'platform') {
    return <PlatformOverview stats={data} />;
  }

  return <BorrowerHome />;
};

export default OverviewPage;
