'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Mail, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import type { PublicSite, SessionUser } from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/form-field';
import { GoogleIcon } from '@/components/auth/google-icon';
import {
  ApiError,
  googleSignInUrl,
  requestSignInCode,
  verifySignInCode,
  type CodeDestination,
} from '@/lib/api';

type Channel = 'email' | 'phone';

const RESEND_SECONDS = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const destinationOf = (channel: Channel, value: string): CodeDestination =>
  channel === 'email' ? { email: value.trim().toLowerCase() } : { phone: value.trim() };

/**
 * Client (borrower) sign-in for one lender: a one-time code by email or SMS,
 * or Google. No passwords — a client proves they hold the address or number
 * the lender has on file.
 */
export const ClientSignIn = ({
  site,
  onSignedIn,
}: {
  site: PublicSite;
  onSignedIn: (token: string, user: SessionUser) => void;
}) => {
  const [channel, setChannel] = useState<Channel>('email');
  const [value, setValue] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);

    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (sentTo) codeRef.current?.focus();
  }, [sentTo]);

  const valid =
    channel === 'email' ? EMAIL_PATTERN.test(value.trim()) : value.replace(/\D/g, '').length >= 8;

  const send = async (): Promise<void> => {
    if (!valid) {
      setError(channel === 'email' ? 'Enter a valid email address' : 'Enter a valid phone number');

      return;
    }

    setBusy(true);
    setError(null);

    try {
      await requestSignInCode(site.slug, destinationOf(channel, value));
      setSentTo(value.trim());
      setCode('');
      setCooldown(RESEND_SECONDS);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 429
          ? 'Too many attempts. Please wait a few minutes and try again.'
          : 'We could not send a code just now. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const verify = async (candidate: string): Promise<void> => {
    if (!sentTo || candidate.length !== 6) return;
    setBusy(true);
    setError(null);

    try {
      const session = await verifySignInCode(site.slug, destinationOf(channel, sentTo), candidate);

      onSignedIn(session.accessToken, session.user);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not sign in');
      setCode('');
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <form
        className="space-y-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void verify(code);
        }}
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          If <span className="font-medium text-foreground">{sentTo}</span> is on file with{' '}
          {site.name}, a 6-digit code is on its way. It expires in 5 minutes.
        </p>
        <FormField label="Sign-in code" htmlFor="code" error={error ?? undefined}>
          <Input
            id="code"
            ref={codeRef}
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="••••••"
            className="h-12 text-center font-mono text-xl tracking-[0.5em]"
            onChange={(event) => {
              const next = event.target.value.replace(/\D/g, '').slice(0, 6);

              setCode(next);

              if (next.length === 6) void verify(next);
            }}
          />
        </FormField>
        <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          Sign in
        </Button>
        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setSentTo(null);
              setError(null);
            }}
          >
            <ArrowLeft className="size-3.5" />
            Use a different {channel === 'email' ? 'email' : 'number'}
          </button>
          <button
            type="button"
            className="font-medium disabled:font-normal disabled:text-muted-foreground"
            disabled={cooldown > 0 || busy}
            onClick={() => {
              void send().then(() => toast.success('We sent a new code'));
            }}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      {site.signIn.google ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full"
            onClick={() => {
              window.location.href = googleSignInUrl(site.slug);
            }}
          >
            <GoogleIcon className="size-4" />
            Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or get a one-time code
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      ) : null}

      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {channel === 'email' ? (
          <FormField
            label="Email address"
            htmlFor="client-email"
            error={error ?? undefined}
            description={`The email you gave ${site.name} when you applied.`}
          >
            <Input
              id="client-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </FormField>
        ) : (
          <FormField
            label="Mobile number"
            htmlFor="client-phone"
            error={error ?? undefined}
            description={`The number you gave ${site.name} when you applied.`}
          >
            <Input
              id="client-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              placeholder="081 123 4567"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </FormField>
        )}
        <Button type="submit" className="h-10 w-full" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {channel === 'email' ? 'Email me a code' : 'Text me a code'}
        </Button>
      </form>

      {site.signIn.sms ? (
        <button
          type="button"
          className="mx-auto flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          onClick={() => {
            setChannel(channel === 'email' ? 'phone' : 'email');
            setValue('');
            setError(null);
          }}
        >
          {channel === 'email' ? (
            <Smartphone className="size-3.5" />
          ) : (
            <Mail className="size-3.5" />
          )}
          {channel === 'email' ? 'Use my mobile number instead' : 'Use my email instead'}
        </button>
      ) : null}
    </div>
  );
};
