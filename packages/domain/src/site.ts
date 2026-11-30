import { z } from 'zod';
import { LoanType, PlanId, TenantStatus } from './enums';

/**
 * Tenant websites. Every lender gets a public landing + apply site, reached at
 * `<slug>.<platform root domain>` or at a domain of their own. This module is
 * the single source of truth for which host belongs to which site, which
 * landing-page templates exist and who may use them, and the shape of the
 * site description the API hands to the web app.
 */

// ── Templates ────────────────────────────────────────────────────────────────

export interface SiteTemplate {
  id: string;
  name: string;
  description: string;
  /** When set, only the tenant with this slug may use (or see) the template. */
  exclusiveToSlug?: string;
}

export const SITE_TEMPLATES = [
  {
    id: 'trust',
    name: 'Trust',
    description: 'Calm and established. Serif headings, generous space, a quiet palette.',
  },
  {
    id: 'fintech',
    name: 'Fintech',
    description: 'Crisp and modern. Product-style layout with the calculator up front.',
  },
  {
    id: 'bold',
    name: 'Bold Growth',
    description: 'Loud and energetic. Big type and strong blocks of your brand colour.',
  },
  {
    id: 'rfs',
    name: 'Raccoons Financial Services',
    description: 'The bespoke Raccoons site.',
    exclusiveToSlug: 'rfs',
  },
] as const satisfies readonly SiteTemplate[];

export type SiteTemplateId = (typeof SITE_TEMPLATES)[number]['id'];

export const DEFAULT_SITE_TEMPLATE: SiteTemplateId = 'trust';

const TEMPLATE_IDS: ReadonlySet<string> = new Set(SITE_TEMPLATES.map((template) => template.id));

export const isSiteTemplateId = (value: string): value is SiteTemplateId => TEMPLATE_IDS.has(value);

/** The templates a tenant may choose from (shared ones plus any exclusive to it). */
export const siteTemplatesForTenant = (slug: string): SiteTemplate[] =>
  SITE_TEMPLATES.filter(
    (template: SiteTemplate) => !template.exclusiveToSlug || template.exclusiveToSlug === slug,
  );

export const canUseSiteTemplate = (slug: string, templateId: string): boolean =>
  siteTemplatesForTenant(slug).some((template) => template.id === templateId);

/**
 * The template a stored value resolves to for a tenant. Unknown values and
 * templates the tenant may not use fall back to the default, so a stale row can
 * never render another lender's exclusive site.
 */
export const resolveSiteTemplate = (slug: string, stored: string | null): SiteTemplateId =>
  stored && isSiteTemplateId(stored) && canUseSiteTemplate(slug, stored)
    ? stored
    : DEFAULT_SITE_TEMPLATE;

// ── Slugs and hosts ──────────────────────────────────────────────────────────

/**
 * Subdomain labels a tenant can never take: they are (or may become) platform
 * hosts, or would be misleading on a lender's address.
 */
export const RESERVED_SLUGS: readonly string[] = [
  'www',
  'app',
  'api',
  'admin',
  'pilot',
  'portal',
  'dashboard',
  'platform',
  'loanpilot',
  'mail',
  'send',
  'smtp',
  'imap',
  'pop',
  'mx',
  'webmail',
  'autodiscover',
  'autoconfig',
  'ipv4',
  'ipv6',
  'ftp',
  'ns1',
  'ns2',
  'static',
  'assets',
  'cdn',
  'status',
  'docs',
  'help',
  'support',
  'billing',
  'login',
  'auth',
  'staging',
  'dev',
  'test',
];

const RESERVED_SLUG_SET: ReadonlySet<string> = new Set(RESERVED_SLUGS);

/** A tenant slug: a DNS label, 3–32 characters, not reserved. */
export const tenantSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/,
    'Use 3–32 lowercase letters, digits or hyphens, starting with a letter',
  )
  .refine((slug) => !slug.includes('--'), 'Hyphens cannot be doubled')
  .refine((slug) => !RESERVED_SLUG_SET.has(slug), 'That address is reserved');

/** Lower-case a Host header value and drop any port and trailing dot. */
export const normalizeHost = (host: string): string =>
  host.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');

/** A bare domain name a tenant brings (no scheme, path or port; `www.` is dropped). */
export const customDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.replace(/^www\./, ''))
  .pipe(
    z
      .string()
      .regex(
        /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
        'Enter a domain like example.com',
      ),
  );

export type HostTarget =
  /** The platform's own marketing site. */
  | { kind: 'platform' }
  /** `<slug>.<root>` — look the tenant up by slug. */
  | { kind: 'slug'; slug: string }
  /** Anything else — look the tenant up by its own domain (`www.` already dropped). */
  | { kind: 'domain'; domain: string };

/**
 * Classify a request host against the platform root domain. Only the shape is
 * decided here; whether a tenant actually owns the slug or domain is the API's
 * lookup. With no root domain configured every host is treated as a tenant's
 * own domain.
 */
export const classifyHost = (host: string, rootDomain: string | null): HostTarget => {
  const name = normalizeHost(host);
  const bare = name.replace(/^www\./, '');
  const root = rootDomain ? normalizeHost(rootDomain) : null;

  if (root && bare === root) {
    return { kind: 'platform' };
  }

  if (root && name.endsWith(`.${root}`)) {
    const label = name.slice(0, -(root.length + 1));

    // Only a single label is a tenant; deeper names are never issued.
    if (label && !label.includes('.') && !RESERVED_SLUG_SET.has(label)) {
      return { kind: 'slug', slug: label };
    }
  }

  return { kind: 'domain', domain: bare };
};

// ── Site content ─────────────────────────────────────────────────────────────

const copy = (max: number) => z.string().trim().max(max);

/**
 * The words a lender can change on their landing page. Everything is optional:
 * a template supplies sensible copy for whatever is left blank.
 */
export const siteContentSchema = z.object({
  tagline: copy(80).optional(),
  headline: copy(120).optional(),
  subheadline: copy(280).optional(),
  about: copy(1200).optional(),
  /** WhatsApp number shown as a chat button; digits with country code. */
  whatsapp: copy(20).optional(),
  /** Trading hours line, e.g. "Mon–Fri 08:00–17:00". */
  hours: copy(120).optional(),
  /** The loan types advertised; empty or missing means all of them. */
  loanTypes: z.array(z.nativeEnum(LoanType)).max(3).optional(),
});
export type SiteContent = z.infer<typeof siteContentSchema>;

/** Parse stored content leniently: a malformed row degrades to template defaults. */
export const parseSiteContent = (stored: unknown): SiteContent => {
  const parsed = siteContentSchema.safeParse(stored ?? {});

  return parsed.success ? parsed.data : {};
};

/** Settings → Website: what a lender admin may change about their site. */
export const updateSiteSchema = z.object({
  template: z.string().refine(isSiteTemplateId, 'Unknown template').optional(),
  content: siteContentSchema.optional(),
});
export type UpdateSiteInput = z.infer<typeof updateSiteSchema>;

/** How clients of a lender may sign in to their portal. */
export interface SiteSignInMethods {
  /** One-time code by email. */
  email: boolean;
  /** One-time code by SMS (needs an SMS vendor). */
  sms: boolean;
  google: boolean;
}

/** Everything the web app and the sign-in pages need to render one lender's brand. */
export interface PublicSite {
  slug: string;
  name: string;
  short: string;
  /** Brand colour as `#rrggbb`. */
  accent: string;
  /** Public URL of the lender's logo, when one is uploaded. */
  logoUrl: string | null;
  status: TenantStatus;
  template: SiteTemplateId;
  content: SiteContent;
  legalName: string | null;
  licenceNo: string | null;
  contact: {
    phone: string | null;
    email: string | null;
    address: string | null;
    town: string | null;
    website: string | null;
  };
  /** Canonical origin of the lender's public site. */
  siteUrl: string;
  /** Where the lender's clients and staff sign in. */
  portalUrl: string;
  signIn: SiteSignInMethods;
}

/** Answer to "what is served on this host?". */
export type SiteLookup =
  | { kind: 'platform'; portalUrl: string }
  | { kind: 'tenant'; site: PublicSite };

// ── Tenant enrolment (platform operators) ────────────────────────────────────

const accentSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #25397a');

export const createTenantSchema = z.object({
  name: z.string().trim().min(2, 'Enter the lender name').max(80),
  /** 2–4 character monogram shown where there is no room for the name. */
  short: z
    .string()
    .trim()
    .min(2, 'At least 2 characters')
    .max(4, 'At most 4 characters')
    .transform((value) => value.toUpperCase()),
  slug: tenantSlugSchema,
  accent: accentSchema.default('#25397a'),
  town: z.string().trim().max(80).optional(),
  plan: z.nativeEnum(PlanId).default(PlanId.Starter),
  template: z.string().refine(isSiteTemplateId, 'Unknown template').default(DEFAULT_SITE_TEMPLATE),
  adminName: z.string().trim().min(2, 'Enter the administrator name').max(80),
  adminEmail: z.string().trim().toLowerCase().email('Enter a valid email'),
});
export type CreateTenantInput = z.infer<typeof createTenantSchema>;
/** The form's shape before defaults are applied (what `zodResolver` hands back in). */
export type CreateTenantFormInput = z.input<typeof createTenantSchema>;

export const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  short: z
    .string()
    .trim()
    .min(2)
    .max(4)
    .transform((value) => value.toUpperCase())
    .optional(),
  accent: accentSchema.optional(),
  town: z.string().trim().max(80).nullable().optional(),
  plan: z.nativeEnum(PlanId).optional(),
  status: z.nativeEnum(TenantStatus).optional(),
  /** Empty string or null clears the domain. */
  customDomain: z
    .union([customDomainSchema, z.literal('').transform(() => null), z.null()])
    .optional(),
});
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;

/** One row of the platform's tenant list. */
export interface TenantRow {
  id: string;
  slug: string;
  name: string;
  short: string;
  accent: string;
  town: string | null;
  plan: PlanId;
  status: TenantStatus;
  template: SiteTemplateId;
  customDomain: string | null;
  siteUrl: string;
  joinedAt: string;
  staff: number;
  borrowers: number;
  openLoans: number;
  /** Outstanding balance on open loans, in cents. */
  bookValue: number;
  pendingApplications: number;
  /** The first administrator, for chasing an unaccepted invitation. */
  admin: { name: string; email: string; status: string } | null;
}
