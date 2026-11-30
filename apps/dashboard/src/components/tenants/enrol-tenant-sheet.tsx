'use client';

import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Check, Copy, Loader2 } from 'lucide-react';
import {
  DEFAULT_SITE_TEMPLATE,
  PlanId,
  createTenantSchema,
  siteTemplatesForTenant,
  type CreateTenantInput,
  type TenantRow,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { FormField, selectClass } from '@/components/form-field';
import { TemplatePicker } from '@/components/tenants/template-picker';
import { PLAN_LABELS, hostOf } from '@/components/tenants/tenant-labels';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface Created {
  tenant: TenantRow;
  acceptUrl: string;
}

/** "Kalahari Cash (Pty) Ltd" → "kalahari-cash": a starting point the operator can edit. */
const suggestSlug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\b(pty|ltd|cc|inc|limited)\b/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/, '');

const suggestShort = (name: string): string =>
  name
    .split(/\s+/)
    .filter((word) => /^[a-z]/i.test(word))
    .slice(0, 3)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

const DEFAULTS: CreateTenantInput = {
  name: '',
  short: '',
  slug: '',
  accent: '#25397a',
  town: '',
  plan: PlanId.Starter,
  template: DEFAULT_SITE_TEMPLATE,
  adminName: '',
  adminEmail: '',
};

const isField = (path: string): path is keyof CreateTenantInput => path in DEFAULTS;

export const EnrolTenantSheet = ({
  open,
  onOpenChange,
  siteUrlPattern,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** e.g. `https://{slug}.example.com`; shows the operator the address being claimed. */
  siteUrlPattern: string;
  onCreated: () => void;
}) => {
  const { token } = useAuth();
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);
  // Until the operator edits them, the address and monogram follow the name.
  const [autoFilled, setAutoFilled] = useState({ slug: true, short: true });
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateTenantInput>({
    resolver: zodResolver(createTenantSchema),
    defaultValues: DEFAULTS,
  });
  const [slug, accent] = useWatch({ control, name: ['slug', 'accent'] });
  const address = hostOf(siteUrlPattern.replace('{slug}', slug || 'your-lender'));

  const close = (): void => {
    onOpenChange(false);
    // Let the sheet animate out before the form empties.
    window.setTimeout(() => {
      reset(DEFAULTS);
      setCreated(null);
      setCopied(false);
      setAutoFilled({ slug: true, short: true });
    }, 200);
  };

  const submit = handleSubmit(async (values) => {
    try {
      const result = await apiFetch<Created>('/platform/tenants', {
        method: 'POST',
        body: values,
        token,
      });

      setCreated(result);
      onCreated();
    } catch (caught) {
      if (caught instanceof ApiError) {
        for (const issue of caught.issues) {
          if (isField(issue.path)) setError(issue.path, { message: issue.message });
        }

        if (caught.status === 409 && /address/i.test(caught.message)) {
          setError('slug', { message: caught.message });
        } else if (caught.status === 409) {
          setError('adminEmail', { message: caught.message });
        } else if (caught.issues.length === 0) {
          toast.error(caught.message);
        }

        return;
      }

      toast.error('Could not enrol the lender');
    }
  });

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <SheetContent className="flex w-full flex-col overflow-y-auto data-[side=right]:sm:max-w-xl">
        {created ? (
          <>
            <SheetHeader>
              <SheetTitle>{created.tenant.name} is enrolled</SheetTitle>
              <SheetDescription>
                Their site is live at{' '}
                <a
                  href={created.tenant.siteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  {hostOf(created.tenant.siteUrl)}
                </a>{' '}
                and they start on a trial.
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4">
              <p className="text-sm text-muted-foreground">
                We emailed {created.tenant.admin?.name ?? 'the administrator'} an invitation to set
                a password. If it does not arrive, send them this link. It works once and expires in
                7 days.
              </p>
              <div className="flex gap-2">
                <Input readOnly value={created.acceptUrl} className="font-mono text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard.writeText(created.acceptUrl).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    });
                  }}
                >
                  {copied ? <Check /> : <Copy />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>
            <SheetFooter>
              <Button type="button" onClick={close}>
                Done
              </Button>
            </SheetFooter>
          </>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle>Enrol a lender</SheetTitle>
              <SheetDescription>
                Creates their workspace, their public site and an invitation for their first
                administrator.
              </SheetDescription>
            </SheetHeader>
            <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
              <div className="space-y-7 px-4">
                <section className="space-y-4">
                  <h3 className="text-sm font-semibold">The lender</h3>
                  <FormField label="Trading name" htmlFor="name" error={errors.name?.message}>
                    <Input
                      id="name"
                      placeholder="Kalahari Cash"
                      {...register('name', {
                        onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                          const name = event.target.value;

                          if (autoFilled.slug) setValue('slug', suggestSlug(name));

                          if (autoFilled.short) setValue('short', suggestShort(name));
                        },
                      })}
                    />
                  </FormField>
                  <FormField
                    label="Site address"
                    htmlFor="slug"
                    error={errors.slug?.message}
                    description={
                      <>
                        Their site will be at{' '}
                        <span className="font-medium text-foreground">{address}</span>. It cannot be
                        changed later.
                      </>
                    }
                  >
                    <Input
                      id="slug"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="kalahari-cash"
                      {...register('slug', {
                        onChange: () => setAutoFilled((state) => ({ ...state, slug: false })),
                      })}
                    />
                  </FormField>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label="Monogram"
                      htmlFor="short"
                      error={errors.short?.message}
                      description="2–4 letters, shown where space is tight."
                    >
                      <Input
                        id="short"
                        maxLength={4}
                        className="uppercase"
                        {...register('short', {
                          onChange: () => setAutoFilled((state) => ({ ...state, short: false })),
                        })}
                      />
                    </FormField>
                    <FormField label="Town" htmlFor="town" optional error={errors.town?.message}>
                      <Input id="town" placeholder="Windhoek" {...register('town')} />
                    </FormField>
                    <FormField label="Brand colour" htmlFor="accent" error={errors.accent?.message}>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="Pick brand colour"
                          className="h-9 w-11 shrink-0 cursor-pointer rounded-md border bg-transparent p-1"
                          value={/^#[0-9a-fA-F]{6}$/.test(accent ?? '') ? accent : '#25397a'}
                          onChange={(event) =>
                            setValue('accent', event.target.value, { shouldValidate: true })
                          }
                        />
                        <Input id="accent" className="font-mono" {...register('accent')} />
                      </div>
                    </FormField>
                    <FormField label="Plan" htmlFor="plan">
                      <select id="plan" className={selectClass} {...register('plan')}>
                        {Object.values(PlanId).map((plan) => (
                          <option key={plan} value={plan}>
                            {PLAN_LABELS[plan]}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </div>
                </section>

                <section className="space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold">Landing page</h3>
                    <p className="text-xs text-muted-foreground">
                      A starting look for their public site. They can change it in Settings.
                    </p>
                  </div>
                  <Controller
                    control={control}
                    name="template"
                    render={({ field }) => (
                      <TemplatePicker
                        templates={siteTemplatesForTenant(slug ?? '')}
                        value={field.value ?? DEFAULT_SITE_TEMPLATE}
                        accent={/^#[0-9a-fA-F]{6}$/.test(accent ?? '') ? (accent ?? '') : '#25397a'}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </section>

                <section className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold">First administrator</h3>
                    <p className="text-xs text-muted-foreground">
                      Gets full access and can invite the rest of their team.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label="Full name"
                      htmlFor="adminName"
                      error={errors.adminName?.message}
                    >
                      <Input id="adminName" autoComplete="off" {...register('adminName')} />
                    </FormField>
                    <FormField
                      label="Work email"
                      htmlFor="adminEmail"
                      error={errors.adminEmail?.message}
                    >
                      <Input
                        id="adminEmail"
                        type="email"
                        autoComplete="off"
                        {...register('adminEmail')}
                      />
                    </FormField>
                  </div>
                </section>
              </div>
              <SheetFooter className="mt-6">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="animate-spin" /> : null}
                  Enrol lender and send invitation
                </Button>
                <Button type="button" variant="outline" onClick={close} disabled={isSubmitting}>
                  Cancel
                </Button>
              </SheetFooter>
            </form>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
};
