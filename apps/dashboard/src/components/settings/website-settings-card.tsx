'use client';

import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import {
  LoanType,
  can,
  siteContentSchema,
  type SiteContent,
  type SiteTemplate,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/form-field';
import { TemplatePicker } from '@/components/tenants/template-picker';
import { hostOf } from '@/components/tenants/tenant-labels';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';
import { useTenantBranding } from '@/lib/tenant-theme';

interface SiteSettings {
  slug: string;
  siteUrl: string;
  portalUrl: string;
  customDomain: string | null;
  template: string;
  content: SiteContent;
  templates: SiteTemplate[];
}

const LOAN_TYPE_OPTIONS: { value: LoanType; label: string }[] = [
  { value: LoanType.Payday, label: 'Payday & short-term' },
  { value: LoanType.Business, label: 'Business' },
  { value: LoanType.Collateral, label: 'Collateral-backed' },
];

const ALL_LOAN_TYPES = LOAN_TYPE_OPTIONS.map((option) => option.value);

const CopyLink = ({ label, url }: { label: string; url: string }) => {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="truncate text-sm text-muted-foreground">{hostOf(url)}</div>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void navigator.clipboard.writeText(url).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<a href={url} target="_blank" rel="noreferrer" />}
        >
          <ExternalLink />
          Open
        </Button>
      </div>
    </div>
  );
};

/** Settings → Website: the public landing page's look and wording. */
export const WebsiteSettingsCard = () => {
  const { user, token } = useAuth();
  const branding = useTenantBranding();
  const { data, loading, refresh } = useApi<SiteSettings>('/settings/site');
  const canEdit = Boolean(user && can(user, 'settings:write'));
  const [template, setTemplate] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SiteContent>({ resolver: zodResolver(siteContentSchema), defaultValues: {} });

  useEffect(() => {
    if (data) {
      reset({ ...data.content, loanTypes: data.content.loanTypes ?? ALL_LOAN_TYPES });
    }
  }, [data, reset]);

  if (loading || !data) {
    return <Skeleton className="h-96 w-full rounded-xl" />;
  }

  const chosenTemplate = template ?? data.template;
  const changed = isDirty || chosenTemplate !== data.template;

  const save = handleSubmit(async (content) => {
    // Blank fields fall back to the template's own wording, so drop them.
    const trimmed = Object.fromEntries(
      Object.entries(content).filter(([, value]) => (Array.isArray(value) ? true : Boolean(value))),
    );

    try {
      await apiFetch('/settings/site', {
        method: 'PATCH',
        body: { template: chosenTemplate, content: trimmed },
        token,
      });
      toast.success('Website updated. Changes show within a minute.');
      setTemplate(null);
      refresh();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Could not save the website');
    }
  });

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Your addresses</CardTitle>
          <CardDescription>
            Share the website with new customers. Existing clients sign in at the client portal to
            see their loans.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y pt-0">
          <CopyLink label="Public website" url={data.siteUrl} />
          <CopyLink label="Client portal sign-in" url={data.portalUrl} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Design</CardTitle>
          <CardDescription>
            Each design uses your brand colour, logo and business details.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TemplatePicker
            templates={data.templates}
            value={chosenTemplate}
            accent={branding?.accent ?? '#25397a'}
            onChange={setTemplate}
            disabled={!canEdit}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Wording</CardTitle>
          <CardDescription>
            Leave anything blank to use the design’s standard wording. Phone, email, address,
            licence number and logo come from Business details.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <FormField
            label="Headline"
            htmlFor="site-headline"
            optional
            error={errors.headline?.message}
            description="The large line at the top of the page."
            className="sm:col-span-2"
          >
            <Input
              id="site-headline"
              placeholder="Borrow with clarity, repay with confidence."
              disabled={!canEdit}
              {...register('headline')}
            />
          </FormField>
          <FormField
            label="Introduction"
            htmlFor="site-subheadline"
            optional
            error={errors.subheadline?.message}
            className="sm:col-span-2"
          >
            <Textarea
              id="site-subheadline"
              rows={2}
              placeholder="One or two sentences under the headline."
              disabled={!canEdit}
              {...register('subheadline')}
            />
          </FormField>
          <FormField
            label="Tagline"
            htmlFor="site-tagline"
            optional
            error={errors.tagline?.message}
            description="A short phrase above the headline."
          >
            <Input
              id="site-tagline"
              placeholder="By Namibians, for Namibians"
              disabled={!canEdit}
              {...register('tagline')}
            />
          </FormField>
          <FormField
            label="Trading hours"
            htmlFor="site-hours"
            optional
            error={errors.hours?.message}
          >
            <Input
              id="site-hours"
              placeholder="Mon–Fri 08:00–17:00"
              disabled={!canEdit}
              {...register('hours')}
            />
          </FormField>
          <FormField
            label="About your business"
            htmlFor="site-about"
            optional
            error={errors.about?.message}
            className="sm:col-span-2"
          >
            <Textarea
              id="site-about"
              rows={4}
              placeholder="Who you are, how long you have been lending, what you stand for."
              disabled={!canEdit}
              {...register('about')}
            />
          </FormField>
          <FormField
            label="WhatsApp number"
            htmlFor="site-whatsapp"
            optional
            error={errors.whatsapp?.message}
            description="With country code, e.g. 264811234567. Adds a chat button."
          >
            <Input
              id="site-whatsapp"
              inputMode="tel"
              placeholder="264811234567"
              disabled={!canEdit}
              {...register('whatsapp')}
            />
          </FormField>
          <div className="space-y-2">
            <span className="text-sm font-medium">Loans you advertise</span>
            <Controller
              control={control}
              name="loanTypes"
              render={({ field }) => {
                const selected = field.value ?? ALL_LOAN_TYPES;

                return (
                  <div className="space-y-2">
                    {LOAN_TYPE_OPTIONS.map((option) => (
                      <label key={option.value} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={selected.includes(option.value)}
                          disabled={!canEdit}
                          onCheckedChange={(checked) =>
                            field.onChange(
                              checked
                                ? ALL_LOAN_TYPES.filter(
                                    (type) => type === option.value || selected.includes(type),
                                  )
                                : selected.filter((type) => type !== option.value),
                            )
                          }
                        />
                        {option.label}
                      </label>
                    ))}
                  </div>
                );
              }}
            />
          </div>
        </CardContent>
      </Card>

      {canEdit ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={isSubmitting || !changed}>
            {isSubmitting ? <Loader2 className="animate-spin" /> : null}
            Save website
          </Button>
        </div>
      ) : null}
    </form>
  );
};
