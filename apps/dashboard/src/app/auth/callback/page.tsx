'use client';

import { Suspense, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { consumeNext } from '@/lib/next-path';

const Callback = () => {
  const router = useRouter();
  const params = useSearchParams();
  const { loginWithToken } = useAuth();
  // Clearing the fragment below re-renders; the hand-over must only run once.
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    // The API hands the session token over in the URL fragment so it never
    // reaches a server log; `?token=` is still read for links issued before that.
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const token = fragment.get('token') ?? params.get('token');

    // Drop the token from the address bar and history straight away.
    window.history.replaceState(null, '', window.location.pathname);

    if (!token) {
      router.replace('/login?error=oauth');

      return;
    }

    loginWithToken(token)
      .then(() => router.replace(consumeNext()))
      .catch(() => router.replace('/login?error=oauth'));
  }, [params, loginWithToken, router]);

  return (
    <div className="flex min-h-svh items-center justify-center">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  );
};

const AuthCallbackPage = () => (
  <Suspense
    fallback={
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    }
  >
    <Callback />
  </Suspense>
);

export default AuthCallbackPage;
