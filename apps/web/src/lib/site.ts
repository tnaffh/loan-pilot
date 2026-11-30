import { cache } from 'react';
import { TenantStatus, type PublicSite, type SiteLookup } from '@loan-pilot/domain';

/**
 * The API as reached from this server. Inside the production compose network
 * that is the `api` container (`API_INTERNAL_URL`), which keeps server-side
 * lookups off the public internet; elsewhere it falls back to the public URL
 * the browser uses.
 */
const SERVER_API_URL = (
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:4000/api'
).replace(/\/+$/, '');

/** How long a host → site answer is reused before the API is asked again. */
const SITE_REVALIDATE_SECONDS = 60;

/** A DNS host name as the proxy writes it into the URL (lower-case, no port). */
const HOST_PATTERN = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;

export type ResolvedSite =
  | { kind: 'platform'; portalUrl: string }
  | { kind: 'tenant'; site: PublicSite }
  /** No lender is served on this host (or the API could not be reached). */
  | { kind: 'missing' };

/** A "nothing here" answer is trusted only briefly, so an API restart heals fast. */
const MISSING_TTL_MS = 5_000;

const answers = new Map<string, { until: number; value: ResolvedSite }>();

const remember = (host: string, value: ResolvedSite): ResolvedSite => {
  // Unknown hosts are attacker-controlled input: keep the map from growing without bound.
  if (answers.size > 5_000) {
    answers.clear();
  }

  answers.set(host, {
    until:
      Date.now() + (value.kind === 'missing' ? MISSING_TTL_MS : SITE_REVALIDATE_SECONDS * 1000),
    value,
  });

  return value;
};

/**
 * What is served on a host. Shared within a request by React's `cache` (layout,
 * metadata and body make one lookup) and across requests by a small in-process
 * cache. Next's data cache is deliberately not used: it would keep a 404 or an
 * error for as long as a real answer, so a lender's site could stay "not found"
 * for a minute after every deploy while the API restarts.
 */
export const resolveSite = cache(async (hostParam: string): Promise<ResolvedSite> => {
  const host = decodeURIComponent(hostParam).toLowerCase();

  if (!HOST_PATTERN.test(host)) {
    return { kind: 'missing' };
  }

  const cached = answers.get(host);

  if (cached && cached.until > Date.now()) {
    return cached.value;
  }

  try {
    const response = await fetch(`${SERVER_API_URL}/public/site?host=${encodeURIComponent(host)}`, {
      cache: 'no-store',
    });

    if (!response.ok) {
      // The API is unreachable or mid-restart (5xx): serve the last good answer
      // rather than taking a live site down.
      return response.status >= 500 && cached && cached.value.kind !== 'missing'
        ? cached.value
        : remember(host, { kind: 'missing' });
    }

    const lookup: SiteLookup = await response.json();

    return remember(host, lookup);
  } catch {
    return cached && cached.value.kind !== 'missing' ? cached.value : { kind: 'missing' };
  }
});

/** The tenant site on a host when it is open for business; null otherwise. */
export const resolveOpenSite = async (hostParam: string): Promise<PublicSite | null> => {
  const resolved = await resolveSite(hostParam);

  return resolved.kind === 'tenant' && resolved.site.status !== TenantStatus.Suspended
    ? resolved.site
    : null;
};

/**
 * The origin a site should call itself in canonical URLs, sitemaps and social
 * cards: the API's `siteUrl`, or the request host when the API has none
 * configured (single-site installs).
 */
export const siteOrigin = (site: PublicSite, hostParam: string): string =>
  (site.siteUrl || `https://${decodeURIComponent(hostParam)}`).replace(/\/+$/, '');

export interface SitePageProps {
  params: Promise<{ host: string }>;
}
