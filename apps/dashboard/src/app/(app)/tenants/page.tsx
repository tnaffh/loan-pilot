'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Building2,
  ExternalLink,
  Link2,
  MailPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import { TenantStatus, formatNad, isPlatform, type TenantRow } from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EnrolTenantSheet } from '@/components/tenants/enrol-tenant-sheet';
import { EditTenantSheet } from '@/components/tenants/edit-tenant-sheet';
import {
  PLAN_LABELS,
  TENANT_STATUS_LABELS,
  TENANT_STATUS_TONE,
  hostOf,
} from '@/components/tenants/tenant-labels';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const copy = (text: string, done: string): void => {
  void navigator.clipboard.writeText(text).then(() => toast.success(done));
};

const Figure = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="flex flex-col gap-1 p-4">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <span className="text-xl leading-none font-semibold tracking-tight tabular-nums">{value}</span>
    {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
  </div>
);

const TenantsPage = () => {
  const router = useRouter();
  const { user, token } = useAuth();
  const { data: tenants, loading, error, refresh } = useApi<TenantRow[]>('/platform/tenants');
  const { data: config } = useApi<{ siteUrlPattern: string }>('/platform/config');
  const [query, setQuery] = useState('');
  const [enrolOpen, setEnrolOpen] = useState(false);
  const [editing, setEditing] = useState<TenantRow | null>(null);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return (tenants ?? []).filter(
      (tenant) =>
        !needle ||
        tenant.name.toLowerCase().includes(needle) ||
        tenant.slug.includes(needle) ||
        (tenant.town ?? '').toLowerCase().includes(needle),
    );
  }, [tenants, query]);

  if (user && !isPlatform(user.role)) {
    router.replace('/');

    return null;
  }

  const all = tenants ?? [];
  const count = (status: TenantStatus): number =>
    all.filter((tenant) => tenant.status === status).length;
  const totalBook = all.reduce((sum, tenant) => sum + tenant.bookValue, 0);

  const resendInvite = async (tenant: TenantRow): Promise<void> => {
    try {
      const { acceptUrl } = await apiFetch<{ acceptUrl: string }>(
        `/platform/tenants/${tenant.id}/resend-invite`,
        { method: 'POST', token },
      );

      copy(acceptUrl, `Invitation re-sent to ${tenant.admin?.email}. Link copied too.`);
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Could not re-send the invitation');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Lenders</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every organisation on the platform, and where new ones are enrolled.
          </p>
        </div>
        <Button onClick={() => setEnrolOpen(true)}>
          <Plus />
          Enrol lender
        </Button>
      </div>

      <Card className="grid grid-cols-2 gap-0 divide-x divide-y p-0 sm:grid-cols-4 sm:divide-y-0">
        <Figure label="Lenders" value={String(all.length)} />
        <Figure label="Active" value={String(count(TenantStatus.Active))} />
        <Figure
          label="On trial"
          value={String(count(TenantStatus.Trial))}
          hint={
            count(TenantStatus.Suspended) > 0
              ? `${count(TenantStatus.Suspended)} suspended`
              : undefined
          }
        />
        <Figure
          label="Combined loan book"
          value={formatNad(totalBook)}
          hint="Outstanding balances"
        />
      </Card>

      <div className="relative max-w-xs">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search lenders…"
          className="pl-8"
          aria-label="Search lenders"
        />
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[260px]">Lender</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead className="text-right">Loan book</TableHead>
                <TableHead className="text-right">Clients</TableHead>
                <TableHead className="text-right">Staff</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && !tenants
                ? [0, 1, 2].map((row) => (
                    <TableRow key={row}>
                      <TableCell colSpan={8}>
                        <Skeleton className="h-9 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : null}
              {!loading && visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-14 text-center">
                    <Building2 className="mx-auto size-8 text-muted-foreground/60" />
                    <p className="mt-3 text-sm font-medium">
                      {all.length === 0 ? 'No lenders yet' : 'No lenders match your search'}
                    </p>
                    {all.length === 0 ? (
                      <Button className="mt-4" onClick={() => setEnrolOpen(true)}>
                        <Plus />
                        Enrol the first lender
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ) : null}
              {visible.map((tenant) => (
                <TableRow
                  key={tenant.id}
                  className="cursor-pointer"
                  onClick={() => setEditing(tenant)}
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <span
                        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                        style={{ backgroundColor: tenant.accent }}
                      >
                        {tenant.short}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{tenant.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {hostOf(tenant.siteUrl)}
                          {tenant.town ? ` · ${tenant.town}` : ''}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
                        TENANT_STATUS_TONE[tenant.status],
                      )}
                    >
                      {TENANT_STATUS_LABELS[tenant.status]}
                    </span>
                    {tenant.admin?.status === 'invited' ? (
                      <div className="mt-1 text-xs text-muted-foreground">Invitation pending</div>
                    ) : null}
                  </TableCell>
                  <TableCell>{PLAN_LABELS[tenant.plan]}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNad(tenant.bookValue)}
                    <div className="text-xs text-muted-foreground">
                      {tenant.openLoans} open {tenant.openLoans === 1 ? 'loan' : 'loans'}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{tenant.borrowers}</TableCell>
                  <TableCell className="text-right tabular-nums">{tenant.staff}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDate(tenant.joinedAt)}
                  </TableCell>
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Actions for ${tenant.name}`}
                          />
                        }
                      >
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuItem onClick={() => setEditing(tenant)}>
                          <Pencil />
                          Edit lender
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => window.open(tenant.siteUrl, '_blank', 'noreferrer')}
                        >
                          <ExternalLink />
                          Open public site
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() =>
                            copy(
                              `${window.location.origin}/login?tenant=${tenant.slug}`,
                              'Sign-in link copied',
                            )
                          }
                        >
                          <Link2 />
                          Copy sign-in link
                        </DropdownMenuItem>
                        {tenant.admin?.status === 'invited' ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => void resendInvite(tenant)}>
                              <MailPlus />
                              Re-send invitation
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <EnrolTenantSheet
        open={enrolOpen}
        onOpenChange={setEnrolOpen}
        siteUrlPattern={config?.siteUrlPattern ?? 'https://{slug}'}
        onCreated={refresh}
      />
      <EditTenantSheet
        tenant={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSaved={refresh}
      />
    </div>
  );
};

export default TenantsPage;
