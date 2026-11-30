import { PlanId, TenantStatus } from '@loan-pilot/domain';

export const PLAN_LABELS: Record<PlanId, string> = {
  [PlanId.Starter]: 'Starter',
  [PlanId.Growth]: 'Growth',
  [PlanId.Pro]: 'Pro',
};

export const TENANT_STATUS_LABELS: Record<TenantStatus, string> = {
  [TenantStatus.Active]: 'Active',
  [TenantStatus.Trial]: 'Trial',
  [TenantStatus.Suspended]: 'Suspended',
};

/** Dot + text classes for a tenant status pill. */
export const TENANT_STATUS_TONE: Record<TenantStatus, string> = {
  [TenantStatus.Active]: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  [TenantStatus.Trial]: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  [TenantStatus.Suspended]: 'bg-red-500/10 text-red-700 dark:text-red-400',
};

/** Host part of a site URL, for display. */
export const hostOf = (url: string): string => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
