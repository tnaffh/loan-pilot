'use client';

import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import {
  PlanId,
  TenantStatus,
  updateTenantSchema,
  type TenantRow,
  type UpdateTenantInput,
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
import { PLAN_LABELS, TENANT_STATUS_LABELS, hostOf } from '@/components/tenants/tenant-labels';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

const valuesOf = (tenant: TenantRow): UpdateTenantInput => ({
  name: tenant.name,
  short: tenant.short,
  accent: tenant.accent,
  town: tenant.town ?? '',
  plan: tenant.plan,
  status: tenant.status,
  customDomain: tenant.customDomain ?? '',
});

export const EditTenantSheet = ({
  tenant,
  onOpenChange,
  onSaved,
}: {
  /** The lender being edited; null keeps the sheet closed. */
  tenant: TenantRow | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) => {
  const { token } = useAuth();
  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UpdateTenantInput>({
    resolver: zodResolver(updateTenantSchema),
  });
  const [accent, customDomain] = useWatch({ control, name: ['accent', 'customDomain'] });

  useEffect(() => {
    if (tenant) reset(valuesOf(tenant));
  }, [tenant, reset]);

  const submit = handleSubmit(async (values) => {
    if (!tenant) return;

    try {
      await apiFetch<TenantRow>(`/platform/tenants/${tenant.id}`, {
        method: 'PATCH',
        body: values,
        token,
      });
      toast.success(`${values.name ?? tenant.name} updated`);
      onSaved();
      onOpenChange(false);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        setError('customDomain', { message: caught.message });

        return;
      }

      toast.error(caught instanceof ApiError ? caught.message : 'Could not save changes');
    }
  });

  return (
    <Sheet open={Boolean(tenant)} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col overflow-y-auto data-[side=right]:sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{tenant?.name}</SheetTitle>
          <SheetDescription>{tenant ? hostOf(tenant.siteUrl) : null}</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
          <div className="space-y-7 px-4">
            <section className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="Trading name"
                htmlFor="edit-name"
                error={errors.name?.message}
                className="sm:col-span-2"
              >
                <Input id="edit-name" {...register('name')} />
              </FormField>
              <FormField label="Monogram" htmlFor="edit-short" error={errors.short?.message}>
                <Input id="edit-short" maxLength={4} className="uppercase" {...register('short')} />
              </FormField>
              <FormField label="Town" htmlFor="edit-town" optional>
                <Input id="edit-town" {...register('town')} />
              </FormField>
              <FormField label="Brand colour" htmlFor="edit-accent" error={errors.accent?.message}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pick brand colour"
                    className="h-9 w-11 shrink-0 cursor-pointer rounded-md border bg-transparent p-1"
                    value={/^#[0-9a-fA-F]{6}$/.test(accent ?? '') ? accent : '#25397a'}
                    onChange={(event) =>
                      setValue('accent', event.target.value, { shouldDirty: true })
                    }
                  />
                  <Input id="edit-accent" className="font-mono" {...register('accent')} />
                </div>
              </FormField>
              <FormField label="Plan" htmlFor="edit-plan">
                <select id="edit-plan" className={selectClass} {...register('plan')}>
                  {Object.values(PlanId).map((plan) => (
                    <option key={plan} value={plan}>
                      {PLAN_LABELS[plan]}
                    </option>
                  ))}
                </select>
              </FormField>
            </section>

            <section className="space-y-4">
              <FormField
                label="Status"
                htmlFor="edit-status"
                description="Suspending signs out the lender’s staff and clients, stops new applications and takes their site offline. Nothing is deleted."
              >
                <select id="edit-status" className={selectClass} {...register('status')}>
                  {Object.values(TenantStatus).map((status) => (
                    <option key={status} value={status}>
                      {TENANT_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </FormField>
            </section>

            <section className="space-y-3">
              <FormField
                label="Own domain"
                htmlFor="edit-domain"
                optional
                error={errors.customDomain?.message}
                description="Serves the lender’s site on a domain they own, as well as their platform address."
              >
                <Input
                  id="edit-domain"
                  placeholder="example.com"
                  autoCapitalize="none"
                  spellCheck={false}
                  {...register('customDomain')}
                />
              </FormField>
              {customDomain ? (
                <div className="rounded-md border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                  Before saving, the domain has to reach this platform: point{' '}
                  <span className="font-mono text-foreground">{customDomain}</span> and{' '}
                  <span className="font-mono text-foreground">www.{customDomain}</span> at the
                  platform server, add the domain to the web server and issue its certificate. The
                  steps are in <span className="font-mono">docs/INFRASTRUCTURE.md</span>, under
                  “Bringing a lender’s own domain”.
                </div>
              ) : null}
            </section>
          </div>
          <SheetFooter className="mt-6">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Save changes
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
};
