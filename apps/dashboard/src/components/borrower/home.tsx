'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  FilePen,
  FilePlus2,
  Check,
  ExternalLink,
  Mail,
  MessageCircle,
  Phone,
  Printer,
} from 'lucide-react';
import {
  APPLICATION_STEPS,
  InterestMethod,
  LoanStatus,
  formatNad,
  isInstalmentSettled,
  parseApplicationDraft,
  toCents,
  type ApplicationDraftView,
  type PortalMe,
  type PublicSite,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatusBadge } from '@/components/status-badge';
import { Onboarding } from '@/components/portal/onboarding';
import { useRouter } from 'next/navigation';
import { apiFetch, fetchPublicSite } from '@/lib/api';
import { consumeNext } from '@/lib/next-path';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { LoanDetail, LoanRow } from '@/lib/types';

interface StatementLine {
  date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

interface LoanStatement {
  generatedAt: string;
  lines: StatementLine[];
  defaultInterestAccrued: number;
  outstandingBalance: number;
}

interface MyApplication {
  id: string;
  status: string;
  type: string;
  amount: number;
  termMonths: number;
  quotedInstalment: number;
  submittedAt: string;
  decidedAt: string | null;
  declineReason: string | null;
}

const OPEN: readonly LoanStatus[] = [LoanStatus.Active, LoanStatus.Arrears, LoanStatus.PartlyPaid];

const isOpen = (loan: LoanRow): boolean => OPEN.includes(loan.status);

const daysPast = (iso: string | null): number =>
  iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : 0;

const loanTitle = (loan: LoanRow): string =>
  `${loan.type.charAt(0).toUpperCase()}${loan.type.slice(1)} loan · ${formatNad(loan.principal)}`;

const APPLICATION_COPY: Record<string, string> = {
  pending: 'We have your application and will be in touch soon.',
  review: 'A loan officer is reviewing your application.',
  approved: 'Approved. Your loan appears under “My loans” once it is set up.',
  declined: 'We could not approve this application.',
};

/** The lender's contact details and the way back to their website. */
const useLender = (slug: string | null): PublicSite | null => {
  const [site, setSite] = useState<PublicSite | null>(null);

  useEffect(() => {
    if (!slug) return;
    const request = { cancelled: false };

    fetchPublicSite(slug)
      .then((result) => {
        if (!request.cancelled) setSite(result);
      })
      .catch(() => undefined);

    return () => {
      request.cancelled = true;
    };
  }, [slug]);

  return site;
};

const ContactCard = ({ site, overdue }: { site: PublicSite | null; overdue: boolean }) => {
  if (!site) {
    return null;
  }

  const { phone, email } = site.contact;
  const whatsapp = site.content.whatsapp?.replace(/\D/g, '');

  return (
    <Card>
      <CardHeader>
        <CardTitle>{overdue ? 'Arrange your payment' : 'Paying or need help?'}</CardTitle>
        <CardDescription>
          {site.name} takes payments directly. Contact them to pay, settle early or ask a question.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {phone ? (
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={`tel:${phone.replace(/\s/g, '')}`} />}
          >
            <Phone />
            {phone}
          </Button>
        ) : null}
        {whatsapp ? (
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" />}
          >
            <MessageCircle />
            WhatsApp
          </Button>
        ) : null}
        {email ? (
          <Button variant="outline" nativeButton={false} render={<a href={`mailto:${email}`} />}>
            <Mail />
            {email}
          </Button>
        ) : null}
        {site.siteUrl ? (
          <Button
            variant="ghost"
            nativeButton={false}
            render={<a href={site.siteUrl} target="_blank" rel="noreferrer" />}
          >
            <ExternalLink />
            {site.name} website
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
};

const APPLICATION_STATUS_LABEL: Record<string, string> = {
  pending: 'Received',
  review: 'Being reviewed',
  approved: 'Approved',
  declined: 'Not approved',
};

/** Where an application has got to: received → reviewed → decided. */
const ApplicationTracker = ({ application }: { application: MyApplication }) => {
  const decided = application.status === 'approved' || application.status === 'declined';
  const stages = [
    { label: 'Received', date: application.submittedAt, done: true },
    {
      label: 'Being reviewed',
      date: null,
      done: decided || application.status === 'review',
    },
    {
      label: application.status === 'declined' ? 'Not approved' : 'Decision',
      date: application.decidedAt,
      done: decided,
    },
  ];

  return (
    <ol className="mt-4 grid grid-cols-3 gap-2" aria-label="Application progress">
      {stages.map((stage, index) => (
        <li key={stage.label} className="space-y-1.5">
          <span
            className={cn(
              'block h-1.5 rounded-full',
              stage.done
                ? index === 2 && application.status === 'declined'
                  ? 'bg-muted-foreground/50'
                  : 'bg-emerald-500'
                : 'bg-muted',
            )}
          />
          <span
            className={cn(
              'block text-xs',
              stage.done ? 'font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            {stage.label}
          </span>
          {stage.date && stage.done ? (
            <span className="block text-xs text-muted-foreground">{formatDate(stage.date)}</span>
          ) : null}
        </li>
      ))}
    </ol>
  );
};

/** Every application the client has made, newest first, with where each one stands. */
const Applications = ({ applications }: { applications: MyApplication[] }) => (
  <Card>
    <CardHeader>
      <CardTitle>Your applications</CardTitle>
      <CardDescription>
        What you have applied for and where each application stands.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <ul className="divide-y">
        {applications.map((application) => (
          <li key={application.id} className="py-4 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium capitalize">
                  {application.type} loan · {formatNad(application.amount)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {application.termMonths} {application.termMonths === 1 ? 'month' : 'months'}
                  {application.quotedInstalment
                    ? ` · about ${formatNad(application.quotedInstalment)} a month`
                    : ''}
                  {' · '}Ref {application.id.slice(-6).toUpperCase()}
                </div>
              </div>
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-xs font-medium',
                  application.status === 'approved'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : application.status === 'declined'
                      ? 'bg-muted text-muted-foreground'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
                )}
              >
                {APPLICATION_STATUS_LABEL[application.status] ?? application.status}
              </span>
            </div>
            <ApplicationTracker application={application} />
            <p className="mt-3 text-sm text-muted-foreground">
              {application.status === 'declined' && application.declineReason
                ? application.declineReason
                : (APPLICATION_COPY[application.status] ?? '')}
            </p>
          </li>
        ))}
      </ul>
    </CardContent>
  </Card>
);

/** An application the client started and has not submitted yet. */
const DraftCard = ({
  draft,
  onDiscard,
}: {
  draft: ApplicationDraftView;
  onDiscard: () => void;
}) => {
  const values = parseApplicationDraft(draft.data);
  const summary = [
    values.loanType
      ? `${values.loanType.charAt(0).toUpperCase()}${values.loanType.slice(1)} loan`
      : null,
    values.amount ? formatNad(toCents(values.amount)) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:flex-row sm:items-center sm:p-6">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <FilePen className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold tracking-tight">Finish your application</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {summary ? `${summary} · ` : ''}step {draft.step + 1} of {APPLICATION_STEPS.length} ·
          saved {formatDate(draft.updatedAt)}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onDiscard}>
          Discard
        </Button>
        <Button nativeButton={false} render={<Link href="/apply" />}>
          Continue
          <ArrowRight />
        </Button>
      </div>
    </div>
  );
};

const LoanPanel = ({ loan }: { loan: LoanRow }) => {
  const { data: detail } = useApi<LoanDetail>(`/loans/${loan.id}`);
  const { data: statement } = useApi<LoanStatement>(`/loans/${loan.id}/statement`);
  const schedule = detail?.schedule ?? [];
  const open = isOpen(loan);
  const lateDays = open && loan.balance > 0 ? daysPast(loan.nextDueAt) : 0;
  const paidShare = loan.total > 0 ? ((loan.total - loan.balance) / loan.total) * 100 : 0;
  const renews = loan.interestMethod === InterestMethod.MonthlyRenewal;

  return (
    <div className="space-y-4">
      {lateDays > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
          <div>
            <div className="font-medium">
              Your payment was due on {formatDate(loan.nextDueAt)} ({lateDays}{' '}
              {lateDays === 1 ? 'day' : 'days'} ago)
            </div>
            <p className="mt-0.5 text-muted-foreground">
              Interest is charged on overdue amounts. Please pay or contact us as soon as you can.
            </p>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border bg-card p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-sm text-muted-foreground">
              {open ? 'You still owe' : 'This loan is closed'}
            </div>
            <div className="mt-1.5 text-[40px] leading-none font-semibold tracking-tight tabular-nums">
              {formatNad(loan.balance)}
            </div>
          </div>
          <StatusBadge value={loan.status} />
        </div>
        <div
          className="mt-6 h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={Math.round(paidShare)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Share of the loan repaid"
        >
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${paidShare}%` }} />
        </div>
        <div className="mt-2 text-xs text-muted-foreground">
          {formatNad(loan.total - loan.balance)} repaid of {formatNad(loan.total)}
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-5 sm:grid-cols-4">
          {open ? (
            <div>
              <dt className="text-xs text-muted-foreground">Next payment</dt>
              <dd className="mt-0.5 text-sm font-medium tabular-nums">
                {formatNad(Math.min(loan.instalment, loan.balance))}
              </dd>
              <dd
                className={cn(
                  'text-xs',
                  lateDays > 0 ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground',
                )}
              >
                {loan.nextDueAt ? `Due ${formatDate(loan.nextDueAt)}` : 'No date set'}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs text-muted-foreground">Amount borrowed</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums">{formatNad(loan.principal)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Repayment</dt>
            <dd className="mt-0.5 text-sm font-medium">
              {renews
                ? 'Renews monthly until settled'
                : `${loan.instalmentsPaid} of ${loan.instalmentsTotal} instalments paid`}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Paid out</dt>
            <dd className="mt-0.5 text-sm font-medium">{formatDate(loan.disbursedAt)}</dd>
          </div>
        </dl>
      </div>

      <Tabs defaultValue="schedule">
        <TabsList>
          <TabsTrigger value="schedule">Repayment schedule</TabsTrigger>
          <TabsTrigger value="statement">Statement</TabsTrigger>
        </TabsList>

        <TabsContent value="schedule">
          <Card>
            <CardContent>
              {!detail ? (
                <Skeleton className="h-32 w-full" />
              ) : schedule.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">
                  This loan has no fixed instalments.
                </p>
              ) : (
                <ul className="divide-y">
                  {schedule.map((item) => {
                    const settled = isInstalmentSettled(item.status);

                    return (
                      <li
                        key={item.id}
                        className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <span
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                            settled
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : 'bg-muted text-muted-foreground',
                          )}
                        >
                          {settled ? <Check className="size-4" /> : item.number}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium">Instalment {item.number}</div>
                          <div className="text-xs text-muted-foreground">
                            {item.paidAt
                              ? `Paid ${formatDate(item.paidAt)}`
                              : `Due ${formatDate(item.dueAt)}`}
                          </div>
                        </div>
                        <div className="text-sm font-medium tabular-nums">
                          {formatNad(item.amount)}
                        </div>
                        <StatusBadge value={item.status} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="statement">
          <Card>
            <CardHeader>
              <CardTitle>Statement of account</CardTitle>
              <CardDescription>
                {statement
                  ? `As at ${formatDate(statement.generatedAt)}`
                  : 'Every charge and payment'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!statement ? (
                <Skeleton className="h-32 w-full" />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[460px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Date</th>
                          <th className="py-2 pr-3 font-medium">Description</th>
                          <th className="py-2 pr-3 text-right font-medium">Charged</th>
                          <th className="py-2 pr-3 text-right font-medium">Paid</th>
                          <th className="py-2 text-right font-medium">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {statement.lines.map((line, index) => (
                          <tr key={`${line.date}-${index}`}>
                            <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">
                              {formatDate(line.date)}
                            </td>
                            <td className="py-2 pr-3">{line.description}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {line.debit ? formatNad(line.debit) : ''}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {line.credit ? formatNad(line.credit) : ''}
                            </td>
                            <td className="py-2 text-right font-medium tabular-nums">
                              {formatNad(line.balance)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                    <div className="text-sm">
                      <span className="text-muted-foreground">Outstanding balance </span>
                      <span className="font-semibold tabular-nums">
                        {formatNad(statement.outstandingBalance)}
                      </span>
                      {statement.defaultInterestAccrued > 0 ? (
                        <span className="text-muted-foreground">
                          {' '}
                          (includes {formatNad(statement.defaultInterestAccrued)} interest on
                          overdue amounts)
                        </span>
                      ) : null}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => window.print()}>
                      <Printer />
                      Print
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

/** Shown to a client with nothing on the go: the way in to their first (or next) loan. */
const ApplyPrompt = ({ lender, first }: { lender: string; first: boolean }) => (
  <div className="flex flex-col items-start gap-4 rounded-2xl border bg-card p-6 sm:flex-row sm:items-center sm:p-8">
    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
      <FilePlus2 className="size-6" />
    </span>
    <div className="flex-1">
      <h2 className="text-lg font-semibold tracking-tight">
        {first ? `Apply for your first loan with ${lender}` : 'Need another loan?'}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        It takes about five minutes. Have your ID, latest payslip and three months of bank
        statements ready.
      </p>
    </div>
    <Button nativeButton={false} render={<Link href="/apply" />}>
      Start an application
      <ArrowRight />
    </Button>
  </div>
);

/** The client portal: one page with a client's loans, schedule, statement and applications. */
export const BorrowerHome = () => {
  const router = useRouter();
  const { user, token, loginWithToken } = useAuth();
  const { data: me, refresh: refreshMe } = useApi<PortalMe>('/portal/me');
  const { data: draft, refresh: refreshDraft } = useApi<ApplicationDraftView | null>(
    me && !me.needsProfile ? '/portal/draft' : null,
  );
  const { data: loans, loading } = useApi<LoanRow[]>(me && !me.needsProfile ? '/loans' : null);
  const { data: applications } = useApi<MyApplication[]>(
    me && !me.needsProfile ? '/applications/mine' : null,
  );
  const site = useLender(user?.tenantSlug ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (!me) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }

  if (me.needsProfile) {
    return (
      <Onboarding
        me={me}
        site={site}
        onDone={() => {
          refreshMe();

          // The session still carries the empty name the account was created with.
          if (token) void loginWithToken(token);

          // Carry on to where they were going (usually the application form,
          // with the loan they chose on the lender's site).
          const next = consumeNext();

          if (next !== '/') router.replace(next);
        }}
      />
    );
  }

  const firstName =
    me.borrower?.firstName ?? me.profile?.firstName ?? user?.name.split(' ')[0] ?? '';
  const lender = site?.name ?? 'your lender';

  if (loading || !loans) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }

  // Open loans first, most recent first within each group.
  const ordered = [...loans].sort(
    (a, b) =>
      Number(isOpen(b)) - Number(isOpen(a)) ||
      (b.disbursedAt ?? '').localeCompare(a.disbursedAt ?? ''),
  );
  const selected = ordered.find((loan) => loan.id === selectedId) ?? ordered[0] ?? null;
  const allApplications = applications ?? [];
  const openApplications = allApplications.filter(
    (application) => application.status !== 'approved' && application.status !== 'declined',
  );
  const anyOverdue = ordered.some(
    (loan) => isOpen(loan) && loan.balance > 0 && daysPast(loan.nextDueAt) > 0,
  );
  const hasOpenLoan = ordered.some(isOpen);
  const inProgress = openApplications.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {firstName ? `Hello, ${firstName}` : 'Hello'}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Your account with {lender}.</p>
        </div>
        {selected && !inProgress && !draft ? (
          <Button variant="outline" nativeButton={false} render={<Link href="/apply" />}>
            <FilePlus2 />
            Apply for a loan
          </Button>
        ) : null}
      </div>

      {ordered.length > 1 ? (
        <div role="tablist" aria-label="Your loans" className="flex gap-2 overflow-x-auto pb-1">
          {ordered.map((loan) => {
            const active = loan.id === selected?.id;

            return (
              <button
                key={loan.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedId(loan.id)}
                className={cn(
                  'shrink-0 rounded-xl border px-4 py-2.5 text-left transition-colors',
                  active ? 'border-foreground bg-muted/50' : 'hover:border-foreground/30',
                )}
              >
                <div className="text-sm font-medium">{loanTitle(loan)}</div>
                <div className="text-xs text-muted-foreground">
                  {isOpen(loan)
                    ? `${formatNad(loan.balance)} owing`
                    : `Closed · paid out ${formatDate(loan.disbursedAt)}`}
                </div>
              </button>
            );
          })}
        </div>
      ) : null}

      {draft ? (
        <DraftCard
          draft={draft}
          onDiscard={() => {
            void apiFetch('/portal/draft', { method: 'DELETE', token })
              .catch(() => undefined)
              .then(() => refreshDraft());
          }}
        />
      ) : null}

      {inProgress ? <Applications applications={allApplications} /> : null}

      {selected ? <LoanPanel key={selected.id} loan={selected} /> : null}

      {!hasOpenLoan && !inProgress && !draft ? (
        <ApplyPrompt lender={lender} first={ordered.length === 0 && allApplications.length === 0} />
      ) : null}

      {allApplications.length > 0 && !inProgress ? (
        <Applications applications={allApplications} />
      ) : null}

      <ContactCard site={site} overdue={anyOverdue} />
    </div>
  );
};
