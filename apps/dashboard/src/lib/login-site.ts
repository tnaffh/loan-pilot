'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { PublicSite } from '@loan-pilot/domain';
import { TENANT_STORAGE_KEY, fetchPublicSite } from '@/lib/api';

/** `?tenant=none` forgets the remembered lender (the "staff of another organisation" exit). */
const FORGET = 'none';

interface LoginSite {
  /** The lender this sign-in page is branded for; null on the plain LoanPilot page. */
  site: PublicSite | null;
  /** False until we know whether there is a lender to brand for. */
  ready: boolean;
}

/**
 * Which lender the public auth pages are branded for: the `?tenant=` a lender's
 * website linked with, else the one this device last signed in through. The
 * slug is only branding and the lender a client code is requested from — it
 * grants nothing; the API decides who may sign in.
 */
export const useLoginSite = (): LoginSite => {
  const params = useSearchParams();
  const requested = params.get('tenant');
  const [state, setState] = useState<LoginSite>({ site: null, ready: false });

  useEffect(() => {
    const request = { cancelled: false };
    const resolve = async (): Promise<PublicSite | null> => {
      if (requested === FORGET) {
        window.localStorage.removeItem(TENANT_STORAGE_KEY);

        return null;
      }

      const slug = requested ?? window.localStorage.getItem(TENANT_STORAGE_KEY);

      if (!slug) {
        return null;
      }

      try {
        const site = await fetchPublicSite(slug);

        window.localStorage.setItem(TENANT_STORAGE_KEY, site.slug);

        return site;
      } catch {
        // Unknown or removed lender: fall back to the plain page.
        window.localStorage.removeItem(TENANT_STORAGE_KEY);

        return null;
      }
    };

    void resolve().then((site) => {
      if (!request.cancelled) {
        setState({ site, ready: true });
      }
    });

    return () => {
      request.cancelled = true;
    };
  }, [requested]);

  return state;
};
