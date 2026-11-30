'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Mail,
  MessageCircle,
  Phone,
  Printer,
} from 'lucide-react';
import {
  InterestMethod,
  LoanStatus,
  formatNad,
  isInstalmentSettled,
  type PublicSite,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatusBadge } from '@/components/status-badge';
import { fetchPublicSite } from '@/lib/api';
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
            variant="outline"
            nativeButton={false}
            render={<a href={`${site.siteUrl}/apply`} target="_blank" rel="noreferrer" />}
          >
            <ExternalLink />
            Apply for another loan
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
};

const Applications = ({ applications }: { applications: MyApplication[] }) => (
  <Card>
    <CardHeader>
      <CardTitle>Your applications</CardTitle>
    </CardHeader>
    <CardContent>
      <ul className="divide-y">
        {applications.map((application) => (
          <li key={application.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium capitalize">
                {application.type} loan · {formatNad(application.amount)}
              </div>
              <div className="text-xs text-muted-foreground">
                Submitted {formatDate(application.submittedAt)}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {application.status === 'declined' && application.declineReason
                  ? application.declineReason
                  : (APPLICATION_COPY[application.status] ?? '')}
              </p>
            </div>
            <StatusBadge value={application.status} />
          </li>
        ))}
      </ul>
    </CardContent>
  </Card>
);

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

/** The client portal: one page with a client's loans, schedule, statement and applications. */
export const BorrowerHome = () => {
  const { user } = useAuth();
  const { data: loans, loading } = useApi<LoanRow[]>('/loans');
  const { data: applications } = useApi<MyApplication[]>('/applications/mine');
  const site = useLender(user?.tenantSlug ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const firstName = user?.name.split(' ')[0] ?? 'there';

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
  // Approved applications have become loans; show the ones still in motion.
  const openApplications = (applications ?? []).filter(
    (application) => application.status !== 'approved',
  );
  const anyOverdue = ordered.some(
    (loan) => isOpen(loan) && loan.balance > 0 && daysPast(loan.nextDueAt) > 0,
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hello, {firstName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {selected
            ? `Your account with ${site?.name ?? 'your lender'}.`
            : 'You have no loans with us yet.'}
        </p>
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

      {selected ? <LoanPanel key={selected.id} loan={selected} /> : null}

      {openApplications.length > 0 ? <Applications applications={openApplications} /> : null}

      {!selected && openApplications.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            When you apply for a loan, you can follow it here.
          </CardContent>
        </Card>
      ) : null}

      <ContactCard site={site} overdue={anyOverdue} />
    </div>
  );
};
