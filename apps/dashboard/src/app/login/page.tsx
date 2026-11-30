'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { LoginInput, SiteSignInMethods } from '@loan-pilot/domain';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AuthShell } from '@/components/auth/auth-shell';
import { ClientSignIn } from '@/components/auth/client-sign-in';
import { StaffSignIn } from '@/components/auth/staff-sign-in';
import { useAuth } from '@/lib/auth-context';
import { useLoginSite } from '@/lib/login-site';
import { fetchSignInMethods } from '@/lib/api';

const SIGN_IN_ERRORS: Record<string, string> = {
  not_invited: 'That Google account has not been invited. Ask an administrator to add you.',
  not_a_client:
    'We could not find an account for that Google address. Use the email or number you applied with.',
  email_unverified: 'That Google account’s email address is not verified.',
  domain_not_allowed: 'Sign in with your organisation’s Google account.',
  account_disabled: 'This account has been disabled.',
  tenant_suspended: 'This organisation’s account is not available right now.',
  google_disabled: 'Google sign-in is not enabled.',
  oauth: 'Google sign-in did not complete. Please try again.',
};

const MODE_STORAGE_KEY = 'lp_login_mode';

type Mode = 'client' | 'staff';

const LoginForm = () => {
  const router = useRouter();
  const params = useSearchParams();
  const { login, setSession, status } = useAuth();
  const { site, ready } = useLoginSite();
  // Read once on the client; nothing mode-dependent renders before `ready`.
  const [mode, setMode] = useState<Mode>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem(MODE_STORAGE_KEY) === 'staff'
      ? 'staff'
      : 'client',
  );
  const [methods, setMethods] = useState<SiteSignInMethods | null>(null);
  const errorCode = params.get('error');

  useEffect(() => {
    if (status === 'authenticated') router.replace('/');
  }, [status, router]);

  // The plain (no-lender) page still needs to know whether Google is offered.
  useEffect(() => {
    if (ready && !site) {
      fetchSignInMethods()
        .then(setMethods)
        .catch(() => setMethods(null));
    }
  }, [ready, site]);

  const chooseMode = (next: Mode): void => {
    setMode(next);
    window.localStorage.setItem(MODE_STORAGE_KEY, next);
  };

  const signInStaff = async (input: LoginInput): Promise<void> => {
    await login(input);
    router.replace('/');
  };

  const errorBanner = errorCode ? (
    <p
      role="alert"
      className="mb-5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      {SIGN_IN_ERRORS[errorCode] ?? 'Could not sign in. Please try again.'}
    </p>
  ) : null;

  if (!ready) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!site) {
    return (
      <AuthShell
        title="Sign in to LoanPilot"
        subtitle="For lender staff and platform operators."
        footer={
          <p className="text-xs leading-relaxed text-muted-foreground">
            Have a loan with a lender on LoanPilot? Sign in from your lender’s website, under
            “Client sign in”.
          </p>
        }
      >
        {errorBanner}
        <StaffSignIn google={Boolean(methods?.google)} onSubmit={signInStaff} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      site={site}
      title={mode === 'client' ? 'Sign in to your account' : 'Staff sign in'}
      subtitle={
        mode === 'client'
          ? `View your ${site.name} loans, repayments and applications.`
          : `For people who work at ${site.name}.`
      }
      footer={
        <Link
          href="/login?tenant=none"
          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          Not with {site.name}? Sign in to a different organisation
        </Link>
      }
    >
      {errorBanner}
      <Tabs
        value={mode}
        onValueChange={(next) => chooseMode(next === 'staff' ? 'staff' : 'client')}
      >
        <TabsList className="mb-6 grid w-full grid-cols-2">
          <TabsTrigger value="client">I’m a client</TabsTrigger>
          <TabsTrigger value="staff">I work here</TabsTrigger>
        </TabsList>
        <TabsContent value="client">
          <ClientSignIn
            site={site}
            onSignedIn={(token, user) => {
              setSession(token, user);
              router.replace('/');
            }}
          />
        </TabsContent>
        <TabsContent value="staff">
          <StaffSignIn google={site.signIn.google} tenant={site.slug} onSubmit={signInStaff} />
        </TabsContent>
      </Tabs>
    </AuthShell>
  );
};

const LoginPage = () => (
  <Suspense fallback={null}>
    <LoginForm />
  </Suspense>
);

export default LoginPage;
