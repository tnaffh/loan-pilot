'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, Loader2, Mail, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import type { LoginInput, PublicSite, SessionUser } from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GoogleIcon } from '@/components/auth/google-icon';
import {
  ApiError,
  googleSignInUrl,
  requestSignInCode,
  verifySignInCode,
  type CodeDestination,
} from '@/lib/api';

type Step = 'start' | 'code' | 'password';
type Channel = 'email' | 'phone';

const RESEND_SECONDS = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const destinationOf = (channel: Channel, value: string): CodeDestination =>
  channel === 'email' ? { email: value.trim().toLowerCase() } : { phone: value.trim() };

const Divider = ({ label }: { label: string }) => (
  <div className="flex items-center gap-3 text-xs text-muted-foreground">
    <span className="h-px flex-1 bg-border" />
    {label}
    <span className="h-px flex-1 bg-border" />
  </div>
);

const Alert = ({ children }: { children: React.ReactNode }) => (
  <p
    role="alert"
    className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
  >
    {children}
  </p>
);

/**
 * The one sign-in form for everyone (ADR 0012). The person proves an email — a
 * code, or Google — and the API works out who they are: staff, an existing
 * client, or someone new, who gets a client account. Staff can still use their
 * password. There is no "client or staff" choice to make.
 */
export const SignInForm = ({
  site,
  googleEnabled,
  smsEnabled,
  error,
  onSession,
  onPassword,
  onStepChange,
}: {
  /** The lender whose sign-in page this is; null on the plain LoanPilot page. */
  site: PublicSite | null;
  googleEnabled: boolean;
  smsEnabled: boolean;
  /** A reason carried back from Google, shown above the form. */
  error: string | null;
  onSession: (token: string, user: SessionUser) => void;
  onPassword: (input: LoginInput) => Promise<void>;
  onStepChange?: (step: Step) => void;
}) => {
  const [step, setStep] = useState<Step>('start');
  const [channel, setChannel] = useState<Channel>('email');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(error);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const tenant = site?.slug ?? null;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);

    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const go = (next: Step): void => {
    setStep(next);
    setFailure(null);
    onStepChange?.(next);
  };

  const validIdentifier =
    channel === 'email'
      ? EMAIL_PATTERN.test(identifier.trim())
      : identifier.replace(/\D/g, '').length >= 8;

  const sendCode = async (): Promise<boolean> => {
    if (!validIdentifier) {
      setFailure(
        channel === 'email' ? 'Enter a valid email address.' : 'Enter a valid phone number.',
      );

      return false;
    }

    setBusy(true);
    setFailure(null);

    try {
      await requestSignInCode(tenant, destinationOf(channel, identifier));
      setCooldown(RESEND_SECONDS);

      return true;
    } catch (caught) {
      setFailure(
        caught instanceof ApiError && caught.status === 429
          ? 'Too many attempts. Wait a few minutes and try again.'
          : caught instanceof ApiError && caught.status === 403
            ? caught.message
            : 'We could not send a code just now. Please try again.',
      );

      return false;
    } finally {
      setBusy(false);
    }
  };

  const verify = async (candidate: string): Promise<void> => {
    if (candidate.length !== 6) return;
    setBusy(true);
    setFailure(null);

    try {
      const session = await verifySignInCode(tenant, destinationOf(channel, identifier), candidate);

      onSession(session.accessToken, session.user);
    } catch (caught) {
      setFailure(caught instanceof ApiError ? caught.message : 'Could not sign in.');
      setCode('');
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const signInWithPassword = async (): Promise<void> => {
    if (!EMAIL_PATTERN.test(identifier.trim()) || password.length === 0) {
      setFailure('Enter your email and password.');

      return;
    }

    setBusy(true);
    setFailure(null);

    try {
      await onPassword({ email: identifier.trim(), password });
    } catch (caught) {
      setFailure(caught instanceof ApiError ? caught.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'code') {
    return (
      <form
        className="space-y-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void verify(code);
        }}
      >
        <div className="rounded-lg bg-muted/60 px-4 py-3 text-center text-sm">
          <span className="text-muted-foreground">
            {site ? 'We sent a 6-digit code to' : 'If there’s an account for it, we sent a code to'}
          </span>
          <div className="mt-0.5 font-medium break-all">{identifier.trim()}</div>
        </div>
        {failure ? <Alert>{failure}</Alert> : null}
        <div className="space-y-2">
          <Label htmlFor="code">Code</Label>
          <Input
            id="code"
            ref={codeRef}
            autoFocus
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="000000"
            className="h-12 text-center font-mono text-2xl tracking-[0.45em] placeholder:text-muted-foreground/40"
            onChange={(event) => {
              const next = event.target.value.replace(/\D/g, '').slice(0, 6);

              setCode(next);

              if (next.length === 6) void verify(next);
            }}
          />
          <p className="text-xs text-muted-foreground">It expires in 5 minutes.</p>
        </div>
        <Button type="submit" className="h-10 w-full" disabled={busy || code.length !== 6}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          Continue
        </Button>
        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setCode('');
              go('start');
            }}
          >
            <ArrowLeft className="size-3.5" />
            Change {channel === 'email' ? 'email' : 'number'}
          </button>
          <button
            type="button"
            className="font-medium text-foreground hover:underline disabled:font-normal disabled:text-muted-foreground disabled:no-underline"
            disabled={cooldown > 0 || busy}
            onClick={() => {
              void sendCode().then((sent) => {
                if (sent) toast.success('We sent a new code');
              });
            }}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
          </button>
        </div>
      </form>
    );
  }

  if (step === 'password') {
    return (
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void signInWithPassword();
        }}
      >
        {failure ? <Alert>{failure}</Alert> : null}
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              href={site ? `/forgot-password?tenant=${site.slug}` : '/forgot-password'}
              className="text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              autoFocus
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className="pr-10"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
              onClick={() => setShowPassword((shown) => !shown)}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <Button type="submit" className="h-10 w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          Sign in
        </Button>
        <button
          type="button"
          className="mx-auto flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          onClick={() => {
            setChannel('email');
            go('start');
          }}
        >
          <Mail className="size-3.5" />
          Email me a code instead
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      {failure ? <Alert>{failure}</Alert> : null}

      {googleEnabled ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full"
            onClick={() => {
              window.location.href = googleSignInUrl(tenant);
            }}
          >
            <GoogleIcon className="size-4" />
            Continue with Google
          </Button>
          <Divider label="or" />
        </>
      ) : null}

      <form
        className="space-y-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void sendCode().then((sent) => {
            if (sent) go('code');
          });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="identifier">{channel === 'email' ? 'Email' : 'Mobile number'}</Label>
          <Input
            id="identifier"
            autoFocus
            type={channel === 'email' ? 'email' : 'tel'}
            inputMode={channel === 'email' ? 'email' : 'tel'}
            autoComplete={channel === 'email' ? 'email' : 'tel'}
            placeholder={channel === 'email' ? 'you@example.com' : '081 123 4567'}
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
          />
        </div>
        <Button type="submit" className="h-10 w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          Continue with {channel === 'email' ? 'email' : 'phone'}
        </Button>
      </form>

      <div className="flex flex-col items-center gap-2 text-sm">
        {smsEnabled && site ? (
          <button
            type="button"
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setChannel(channel === 'email' ? 'phone' : 'email');
              setIdentifier('');
              setFailure(null);
            }}
          >
            {channel === 'email' ? (
              <Smartphone className="size-3.5" />
            ) : (
              <Mail className="size-3.5" />
            )}
            {channel === 'email' ? 'Use my mobile number' : 'Use my email'}
          </button>
        ) : null}
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => {
            if (channel === 'phone') {
              setChannel('email');
              setIdentifier('');
            }

            go('password');
          }}
        >
          Sign in with a password
        </button>
      </div>
    </div>
  );
};
