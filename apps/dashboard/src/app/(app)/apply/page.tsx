'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, FileCheck2, ShieldCheck } from 'lucide-react';
import {
  isBorrower,
  type ApplicationDraftView,
  type PortalMe,
  type PublicSite,
} from '@loan-pilot/domain';
import { Skeleton } from '@/components/ui/skeleton';
import { ApplyForm } from '@/components/portal/apply/apply-form';
import { parseApplyStart, productsForSite } from '@/components/portal/apply/products';
import { apiFetch, fetchPublicSite } from '@/lib/api';
import { rememberNext } from '@/lib/next-path';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';

const WHAT_YOU_NEED = [
  'Your ID or passport',
  'Your latest payslip',
  'Bank statements for the last 3 months',
];

/** The lender's public site (name, advertised loan types); null until loaded or if unknown. */
const useLenderSite = (slug: string | null): PublicSite | null | undefined => {
  const [state, setState] = useState<{ slug: string; site: PublicSite | null } | null>(null);

  useEffect(() => {
    if (!slug) return;
    const request = { cancelled: false };

    fetchPublicSite(slug)
      .then((site) => {
        if (!request.cancelled) setState({ slug, site });
      })
      .catch(() => {
        if (!request.cancelled) setState({ slug, site: null });
      });

    return () => {
      request.cancelled = true;
    };
  }, [slug]);

  // undefined = still loading
  return state && state.slug === slug ? state.site : undefined;
};

const Apply = () => {
  const router = useRouter();
  const params = useSearchParams();
  const { user, token } = useAuth();
  const client = Boolean(user && isBorrower(user.role));
  const { data: me, error } = useApi<PortalMe>(client ? '/portal/me' : null);
  // The saved, unfinished application (null when there is none).
  const draftRequest = useApi<ApplicationDraftView | null>(client ? '/portal/draft' : null);
  const site = useLenderSite(client ? (user?.tenantSlug ?? null) : null);
  const start = useMemo(() => parseApplyStart(params), [params]);

  // Only clients apply here; staff capture applications from Applications.
  // A new client gives their details on the portal home first.
  const leave = (user && !client) || Boolean(me?.needsProfile);

  useEffect(() => {
    if (!leave) return;

    // A new client gives their details first; come back here (with the loan
    // they chose on the lender's site) once they have.
    if (me?.needsProfile) {
      rememberNext(`${window.location.pathname}${window.location.search}`);
    }

    router.replace('/');
  }, [leave, me, router]);

  if (leave || !user || !token) {
    return null;
  }

  const lender = site?.name ?? 'your lender';

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          My account
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Apply for a loan</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your application goes to {lender}. It takes about five minutes, and you can see how it is
          going from your account afterwards.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4 text-sm sm:flex-row sm:items-center sm:gap-6">
        <span className="flex items-center gap-2 font-medium">
          <FileCheck2 className="size-4 text-muted-foreground" />
          Have these ready
        </span>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
          {WHAT_YOU_NEED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !me || site === undefined || draftRequest.loading ? (
        <Skeleton className="h-[640px] w-full rounded-xl" />
      ) : (
        <ApplyForm
          tenant={user.tenantSlug ?? ''}
          token={token}
          products={productsForSite(site)}
          me={me}
          start={start}
          // Remount when the draft goes away so the form starts blank.
          key={draftRequest.data?.updatedAt ?? 'new'}
          draft={draftRequest.data}
          onStartOver={() => {
            void apiFetch('/portal/draft', { method: 'DELETE', token })
              .catch(() => undefined)
              .then(() => draftRequest.refresh());
          }}
        />
      )}

      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        {site?.licenceNo
          ? `${lender} is a registered microlender, NAMFISA licence ${site.licenceNo}. `
          : ''}
        Every application gets an affordability check: you always keep at least half of your
        take-home pay.
      </p>
    </div>
  );
};

const ApplyPage = () => (
  <Suspense fallback={null}>
    <Apply />
  </Suspense>
);

export default ApplyPage;
