import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { resolveOpenSite } from '@/lib/site';

/** Calculator choices carried through sign-in to prefill the application. */
const CARRIED_PARAMS = ['type', 'amount', 'term'] as const;

// A redirect, never a page of its own: keep it out of search results.
export const metadata: Metadata = { robots: { index: false, follow: true } };

/**
 * Applying needs an account, so `/apply` sends the visitor to the lender's
 * sign-in (which creates the account for a new client) and on to the
 * application form in the client portal. The calculator's choices ride along
 * as `?type=&amount=&term=` so the form opens where they left off.
 */
const ApplyPage = async ({
  params,
  searchParams,
}: {
  params: Promise<{ host: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (!site) {
    notFound();
  }

  const query = await searchParams;
  const carried = new URLSearchParams();

  for (const key of CARRIED_PARAMS) {
    const value = query[key];

    if (typeof value === 'string' && /^[a-z0-9_]{1,20}$/i.test(value)) {
      carried.set(key, value);
    }
  }

  const next = `/apply${carried.size > 0 ? `?${carried.toString()}` : ''}`;
  const separator = site.portalUrl.includes('?') ? '&' : '?';

  redirect(`${site.portalUrl}${separator}next=${encodeURIComponent(next)}`);
};

export default ApplyPage;
