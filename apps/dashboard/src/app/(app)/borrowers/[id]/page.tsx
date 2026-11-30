'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Banknote,
  FileSignature,
  GitMerge,
  Loader2,
  MoreHorizontal,
  Pencil,
} from 'lucide-react';
import {
  LoanStatus,
  can,
  formatNad,
  isLoanOverdue,
  isOpenLoanStatus,
  isUnverifiedId,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { StatStrip } from '@/components/stat-strip';
import { EmptyState } from '@/components/empty-state';
import { Kv } from '@/components/kv';
import { ContactCards } from '@/components/borrowers/contact-cards';
import { BorrowerDocuments } from '@/components/borrowers/borrower-documents';
import { EditBorrowerSheet } from '@/components/borrowers/edit-borrower-sheet';
import { MergeBorrowerDialog } from '@/components/borrowers/merge-borrower-dialog';
import { AuditLog } from '@/components/audit-log';
import { AiReviewPanel } from '@/components/ai/ai-review-panel';
import { ApiError, downloadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';
import { formatDate } from '@/lib/format';
import type { BorrowerDetail } from '@/lib/types';

const BorrowerDetailPage = () => {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token } = useAuth();
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);
  const [downloadingStatement, setDownloadingStatement] = useState(false);
  const { data, loading, error, refresh } = useApi<BorrowerDetail>(
    params.id ? `/borrowers/${params.id}` : null,
  );
  const canEdit = Boolean(user && can(user, 'borrowers:write'));
  const canMerge = Boolean(user && can(user, 'borrowers:manage'));

  if (loading || !data) {
    return (
      <div>
        <PageHeader back={{ href: '/borrowers', label: 'Borrowers' }} title="Borrower" />
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : (
          <Skeleton className="h-64 w-full rounded-xl" />
        )}
      </div>
    );
  }

  const activeLoan = data.loans.find((loan) => isOpenLoanStatus(loan.status));

  // The statement letter is a signed, stamped PDF rendered by the API; it lands
  // under its own name ("Statement of Account - <name> - <date>.pdf").
  const downloadStatement = async () => {
    setDownloadingStatement(true);

    try {
      await downloadFile(
        `/borrowers/${data.id}/statement-letter`,
        'Statement of Account.pdf',
        token,
      );
    } catch (downloadError) {
      toast.error(
        downloadError instanceof ApiError
          ? downloadError.message
          : 'Could not download the statement',
      );
    } finally {
      setDownloadingStatement(false);
    }
  };

  const summary = (() => {
    const open = data.loans.filter((loan) => isOpenLoanStatus(loan.status));
    const outstanding = open.reduce((sum, loan) => sum + loan.balance, 0);
    const lifetime = data.loans.reduce((sum, loan) => sum + loan.principal, 0);

    return { active: open.length, outstanding, lifetime, total: data.loans.length };
  })();

  const fullName = `${data.firstName} ${data.lastName}`;
  const unverified = isUnverifiedId(data.idNumber);

  return (
    <div>
      <PageHeader
        back={{ href: '/borrowers', label: 'Borrowers' }}
        title={fullName}
        meta={
          unverified ? (
            <Badge
              variant="outline"
              className="border-amber-300 text-amber-700 dark:border-amber-500/40 dark:text-amber-400"
              title="This ID is a placeholder or fails validation — edit it or merge duplicate records."
            >
              <AlertTriangle /> Unverified ID
            </Badge>
          ) : null
        }
        description={`${data.phone} · client since ${formatDate(data.since)}`}
        action={
          <>
            {canEdit ? (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil /> Edit
              </Button>
            ) : null}
            <Button onClick={downloadStatement} disabled={downloadingStatement}>
              {downloadingStatement ? <Loader2 className="animate-spin" /> : <FileSignature />}
              Statement letter
            </Button>
            {canMerge ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="icon" aria-label="More actions">
                      <MoreHorizontal />
                    </Button>
                  }
                />
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setMerging(true)}>
                    <GitMerge /> Merge a duplicate into this record
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      />

      <StatStrip
        items={[
          {
            label: 'Outstanding',
            value: formatNad(summary.outstanding),
            hint:
              summary.active === 0
                ? 'No open loans'
                : `${summary.active} open ${summary.active === 1 ? 'loan' : 'loans'}`,
          },
          {
            label: 'Next instalment',
            value: activeLoan ? formatNad(activeLoan.instalment) : '—',
            hint: activeLoan?.nextDueAt ? `Due ${formatDate(activeLoan.nextDueAt)}` : undefined,
            tone: activeLoan && isLoanOverdue(activeLoan) ? 'red' : 'default',
          },
          { label: 'Monthly income', value: formatNad(data.monthlyIncome) },
          {
            label: 'Lifetime borrowed',
            value: formatNad(summary.lifetime),
            hint: `${summary.total} ${summary.total === 1 ? 'loan' : 'loans'}`,
          },
        ]}
      />

      <Tabs defaultValue="overview" className="mt-6">
        <div className="overflow-x-auto">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="loans">
              Loans
              {data.loans.length > 0 ? (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {data.loans.length}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            {canEdit ? <TabsTrigger value="history">History</TabsTrigger> : null}
          </TabsList>
        </div>

        <TabsContent value="overview" className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Personal details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
                <Kv label="ID number" value={data.idNumber} />
                <Kv label="Phone" value={data.phone} />
                <Kv label="Email" value={data.email || '—'} />
                <Kv label="Collexia client no." value={data.collexiaClientNo ?? '—'} />
                <Kv label="Employer" value={data.employer || '—'} />
                <Kv label="Occupation" value={data.occupation || '—'} />
                {data.gender ? <Kv label="Gender" value={data.gender} /> : null}
                {data.payDay ? <Kv label="Pay day" value={data.payDay} /> : null}
              </dl>
            </CardContent>
          </Card>

          <ContactCards
            borrowerId={data.id}
            addresses={data.addresses}
            bankAccounts={data.bankAccounts}
            canEdit={canEdit}
            onChanged={refresh}
          />
        </TabsContent>

        <TabsContent value="loans" className="mt-4 space-y-4">
          <Card className="gap-0 overflow-hidden py-0">
            {data.loans.length === 0 ? (
              <EmptyState
                icon={Banknote}
                title="No loans yet"
                description="Loans appear here once one is disbursed to this borrower."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-4">Loan</TableHead>
                    <TableHead className="px-4 text-right">Balance</TableHead>
                    <TableHead className="px-4 text-right">Total repayable</TableHead>
                    <TableHead className="px-4">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.loans.map((loan) => (
                    <TableRow
                      key={loan.id}
                      onClick={() => router.push(`/loans/${loan.id}`)}
                      className="cursor-pointer"
                    >
                      <TableCell className="px-4 py-3">
                        <div className="font-medium capitalize">{loan.type} loan</div>
                        <div className="text-xs whitespace-nowrap text-muted-foreground">
                          Disbursed {formatDate(loan.disbursedAt)}
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right tabular-nums">
                        <div className="font-medium">{formatNad(loan.balance)}</div>
                        <div className="text-xs whitespace-nowrap text-muted-foreground">
                          of {formatNad(loan.principal)}
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right tabular-nums">
                        {formatNad(loan.total)}
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <StatusBadge
                          value={isLoanOverdue(loan) ? LoanStatus.Arrears : loan.status}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>

          {activeLoan ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Open loan schedule</CardTitle>
                <CardDescription>{formatNad(activeLoan.instalment)} per instalment</CardDescription>
              </CardHeader>
              <CardContent className="px-2">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>#</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Paid</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeLoan.schedule.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>{item.number}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(item.dueAt)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatNad(item.amount)}
                        </TableCell>
                        <TableCell>
                          <StatusBadge value={item.status} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDate(item.paidAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="documents" className="mt-4 space-y-4">
          <BorrowerDocuments
            borrowerId={data.id}
            documents={data.documents}
            canEdit={canEdit}
            onChanged={refresh}
          />

          <AiReviewPanel
            basePath={`/borrowers/${data.id}`}
            subjectLabel="this borrower's profile"
            variant="card"
          />
        </TabsContent>

        {canEdit ? (
          <TabsContent value="history" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Change history</CardTitle>
                <CardDescription>Corrections made to this record, newest first.</CardDescription>
              </CardHeader>
              <CardContent>
                <AuditLog entries={data.audit} />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>

      {canEdit ? (
        <EditBorrowerSheet
          borrower={data}
          open={editing}
          onOpenChange={setEditing}
          onSaved={refresh}
        />
      ) : null}

      {canMerge ? (
        <MergeBorrowerDialog
          survivor={data}
          open={merging}
          onOpenChange={setMerging}
          onMerged={refresh}
        />
      ) : null}
    </div>
  );
};

export default BorrowerDetailPage;
