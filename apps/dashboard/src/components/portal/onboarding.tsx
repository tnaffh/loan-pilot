'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Mail, ShieldAlert, Smartphone } from 'lucide-react';
import {
  clientProfileSchema,
  parseNamibianId,
  type ClaimContact,
  type ClientProfileInput,
  type PortalMe,
  type PublicSite,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/form-field';
import { DateOfBirthField } from '@/components/date-of-birth-field';
import {
  ApiError,
  accountExistsOf,
  requestAccountClaim,
  saveClientProfile,
  verifyAccountClaim,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

type Existing = { contacts: ClaimContact[]; details: ClientProfileInput };

/**
 * "We found your account": shown when a new sign-up's ID number or phone belongs
 * to an account that already exists. The person proves it is theirs with a code
 * sent to the contact on that account — never to an address they type here —
 * and the two sign-ins are joined.
 */
const ExistingAccount = ({
  existing,
  site,
  onBack,
}: {
  existing: Existing;
  site: PublicSite | null;
  onBack: () => void;
}) => {
  const { token, setSession, logout } = useAuth();
  const [sentTo, setSentTo] = useState<ClaimContact | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const reachable = existing.contacts.filter((contact) => contact.available);
  const lender = site?.name ?? 'your lender';
  const claim = { idNumber: existing.details.idNumber, phone: existing.details.phone };

  const send = async (contact: ClaimContact): Promise<void> => {
    if (!token) return;
    setBusy(true);
    setFailure(null);

    try {
      await requestAccountClaim(token, { ...claim, channel: contact.channel });
      setSentTo(contact);
      setCode('');
    } catch (caught) {
      setFailure(caught instanceof ApiError ? caught.message : 'We could not send a code.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (candidate: string): Promise<void> => {
    if (!token || !sentTo || candidate.length !== 6) return;
    setBusy(true);
    setFailure(null);

    try {
      const session = await verifyAccountClaim(token, {
        ...claim,
        channel: sentTo.channel,
        code: candidate,
      });

      setSession(session.accessToken, session.user);
      toast.success('Your sign-in is now connected to your account');
    } catch (caught) {
      setFailure(caught instanceof ApiError ? caught.message : 'Could not confirm the code.');
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <span className="mb-2 flex size-10 items-center justify-center rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
          <ShieldAlert className="size-5" />
        </span>
        <CardTitle className="text-lg">You already have an account with {lender}</CardTitle>
        <CardDescription>
          These details belong to an account that was set up before, with a different email or
          phone. To keep your loans in one place, confirm it’s you with a code sent to the contact
          on that account.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {failure ? (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        ) : null}

        {sentTo ? (
          <form
            className="space-y-3"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void verify(code);
            }}
          >
            <p className="text-sm text-muted-foreground">
              We sent a 6-digit code to{' '}
              <span className="font-medium text-foreground">{sentTo.masked}</span>.
            </p>
            <Input
              autoFocus
              aria-label="Code"
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              className="h-12 text-center font-mono text-2xl tracking-[0.45em] placeholder:text-muted-foreground/40"
              onChange={(event) => {
                const next = event.target.value.replace(/\D/g, '').slice(0, 6);

                setCode(next);

                if (next.length === 6) void verify(next);
              }}
            />
            <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              Confirm
            </Button>
            <button
              type="button"
              className="text-sm text-muted-foreground hover:text-foreground"
              onClick={() => setSentTo(null)}
            >
              Send it somewhere else
            </button>
          </form>
        ) : reachable.length > 0 ? (
          <div className="space-y-2">
            {reachable.map((contact) => (
              <Button
                key={contact.channel}
                variant="outline"
                className="h-auto w-full justify-start gap-3 py-3"
                disabled={busy}
                onClick={() => void send(contact)}
              >
                {contact.channel === 'email' ? <Mail /> : <Smartphone />}
                <span className="flex flex-col items-start">
                  <span>Send a code to {contact.masked}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {contact.channel === 'email' ? 'By email' : 'By text message'}
                  </span>
                </span>
              </Button>
            ))}
          </div>
        ) : (
          <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
            We can’t reach that account from here. Contact {lender}
            {site?.contact.phone ? ` on ${site.contact.phone}` : ''} and they will help you get back
            into it.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm">
          <button
            type="button"
            className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
            onClick={onBack}
          >
            <ArrowLeft className="size-3.5" />
            Check my details
          </button>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground"
            onClick={logout}
          >
            Sign out and use the other email
          </button>
        </div>
      </CardContent>
    </Card>
  );
};

/**
 * First visit of a new client: who they are, before they can apply. Their
 * answers prefill the application, and are how a second account for the same
 * person is caught.
 */
export const Onboarding = ({
  me,
  site,
  onDone,
}: {
  me: PortalMe;
  site: PublicSite | null;
  onDone: () => void;
}) => {
  const { token } = useAuth();
  const [existing, setExisting] = useState<Existing | null>(null);
  const [dobFromId, setDobFromId] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<ClientProfileInput>({
    resolver: zodResolver(clientProfileSchema),
    defaultValues: {
      firstName: me.profile?.firstName ?? '',
      lastName: me.profile?.lastName ?? '',
      idNumber: me.profile?.idNumber ?? '',
      dateOfBirth: me.profile?.dateOfBirth ?? '',
      phone: me.profile?.phone ?? me.phone ?? '',
    },
  });

  const submit = handleSubmit(async (values) => {
    if (!token) return;

    try {
      await saveClientProfile(token, values);
      onDone();
    } catch (caught) {
      const conflict = accountExistsOf(caught);

      if (conflict) {
        setExisting({ contacts: conflict.contacts, details: values });

        return;
      }

      toast.error(caught instanceof ApiError ? caught.message : 'Could not save your details');
    }
  });

  if (existing) {
    return <ExistingAccount existing={existing} site={site} onBack={() => setExisting(null)} />;
  }

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle className="text-xl">Welcome{site ? ` to ${site.name}` : ''}</CardTitle>
        <CardDescription>
          Tell us who you are so we can set up your account. It takes a minute, and we’ll use it to
          fill in your loan application.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="First name" htmlFor="firstName" error={errors.firstName?.message}>
              <Input id="firstName" autoComplete="given-name" {...register('firstName')} />
            </FormField>
            <FormField label="Surname" htmlFor="lastName" error={errors.lastName?.message}>
              <Input id="lastName" autoComplete="family-name" {...register('lastName')} />
            </FormField>
          </div>
          <FormField
            label="ID or passport number"
            htmlFor="idNumber"
            error={errors.idNumber?.message}
            description="A Namibian ID number fills in your date of birth."
          >
            <Input
              id="idNumber"
              inputMode="numeric"
              autoComplete="off"
              {...register('idNumber', {
                onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                  const parsed = parseNamibianId(event.target.value);

                  if (parsed.dateOfBirth && (!getValues('dateOfBirth') || dobFromId)) {
                    setValue('dateOfBirth', parsed.dateOfBirth, { shouldValidate: true });
                    setDobFromId(true);
                  }
                },
              })}
            />
          </FormField>
          <FormField
            label="Date of birth"
            htmlFor="dateOfBirth"
            error={errors.dateOfBirth?.message}
            description={
              dobFromId ? 'Filled in from your ID number. Check it is right.' : undefined
            }
          >
            <Controller
              control={control}
              name="dateOfBirth"
              render={({ field }) => (
                <DateOfBirthField
                  id="dateOfBirth"
                  value={field.value}
                  onChange={(value) => {
                    setDobFromId(false);
                    field.onChange(value);
                  }}
                  onBlur={field.onBlur}
                  invalid={Boolean(errors.dateOfBirth)}
                />
              )}
            />
          </FormField>
          <FormField
            label="Mobile number"
            htmlFor="phone"
            error={errors.phone?.message}
            description="e.g. 081 123 4567"
          >
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              {...register('phone')}
            />
          </FormField>
          {me.email ? (
            <p className="text-sm text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{me.email}</span>
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" /> : null}
            Continue
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};
