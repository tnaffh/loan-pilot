'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { LoginInput, SessionUser, SiteSignInMethods } from '@loan-pilot/domain';
import { AuthShell } from '@/components/auth/auth-shell';
import { SignInForm } from '@/components/auth/sign-in-form';
import { useAuth } from '@/lib/auth-context';
import { useLoginSite } from '@/lib/login-site';
import { fetchSignInMethods } from '@/lib/api';
import { consumeNext, rememberNext } from '@/lib/next-path';

const SIGN_IN_ERRORS: Record<string, string> = {
  no_account:
    'There is no LoanPilot account for that Google address. If you are a client, sign in from your lender’s website.',
  not_invited:
    'There is no LoanPilot account for that Google address. If you are a client, sign in from your lender’s website.',
  email_unverified: 'That Google account’s email address is not verified. Use a code instead.',
  domain_not_allowed: 'Sign in with your organisation’s Google account.',
  account_disabled: 'This account has been disabled.',
  tenant_suspended: 'This organisation’s account is not available right now.',
  google_disabled: 'Google sign-in is not enabled.',
  oauth: 'Google sign-in did not complete. Please try again.',
};

const LoginForm = () => {
  const router = useRouter();
  const params = useSearchParams();
  const { login, setSession, status } = useAuth();
  const { site, ready } = useLoginSite();
  const [methods, setMethods] = useState<SiteSignInMethods | null>(null);
  const [step, setStep] = useState<'start' | 'code' | 'password'>('start');
  const errorCode = params.get('error');

  // Where to land after signing in (e.g. /apply from a lender's site). Kept in
  // session storage so it survives the round trip through Google.
  useEffect(() => {
    rememberNext(params.get('next'));
  }, [params]);

  useEffect(() => {
    if (status === 'authenticated') router.replace(consumeNext());
  }, [status, router]);

  useEffect(() => {
    if (ready && !site) {
      fetchSignInMethods()
        .then(setMethods)
        .catch(() => setMethods(null));
    }
  }, [ready, site]);

  // Signing in only sets the session; the effect above does the one redirect.
  // Redirecting here as well raced it: the first redirect used up the saved
  // destination and the second sent the person to "/".
  const enter = (token: string, user: SessionUser): void => {
    setSession(token, user);
  };

  const signInWithPassword = async (input: LoginInput): Promise<void> => {
    await login(input);
  };

  if (!ready) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const signIn = site?.signIn ?? methods;
  const titles = {
    start: site ? `Sign in to ${site.name}` : 'Sign in to LoanPilot',
    code: 'Enter your code',
    password: 'Sign in with your password',
  };
  const subtitle =
    step !== 'start'
      ? undefined
      : site
        ? 'New here? Enter your email and we’ll set up your account.'
        : 'For lender staff and LoanPilot operators.';

  return (
    <AuthShell
      site={site}
      title={titles[step]}
      subtitle={subtitle}
      footer={
        site ? (
          <span>By continuing you agree to {site.name}’s terms and privacy policy.</span>
        ) : (
          <span>Have a loan with a lender on LoanPilot? Sign in from your lender’s website.</span>
        )
      }
      below={
        site ? (
          <Link
            href="/login?tenant=none"
            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            Not with {site.name}? Sign in to another organisation
          </Link>
        ) : null
      }
    >
      <SignInForm
        key={site?.slug ?? 'plain'}
        site={site}
        googleEnabled={Boolean(signIn?.google)}
        smsEnabled={Boolean(signIn?.sms)}
        error={
          errorCode ? (SIGN_IN_ERRORS[errorCode] ?? 'Could not sign in. Please try again.') : null
        }
        onSession={enter}
        onPassword={signInWithPassword}
        onStepChange={setStep}
      />
    </AuthShell>
  );
};

const LoginPage = () => (
  <Suspense fallback={null}>
    <LoginForm />
  </Suspense>
);

export default LoginPage;
