import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Tenant, TenantSettings } from '@prisma/client';
import {
  PlanId,
  TenantStatus,
  classifyHost,
  normalizeHost,
  canUseSiteTemplate,
  parseSiteContent,
  resolveSiteTemplate,
  siteTemplatesForTenant,
  type PublicSite,
  type SiteContent,
  type SiteTemplate,
  type SiteTemplateId,
  type SiteLookup,
  type SiteSignInMethods,
  type UpdateSiteInput,
} from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../documents/storage.service';

type TenantWithSettings = Tenant & { settings: TenantSettings | null };

const trimSlash = (value: string): string => value.replace(/\/+$/, '');

/** How long the set of tenant-owned domains is trusted before it is re-read (CORS). */
const DOMAIN_CACHE_TTL_MS = 60_000;

const STATUS_MAP: Record<string, TenantStatus> = {
  active: TenantStatus.Active,
  trial: TenantStatus.Trial,
  suspended: TenantStatus.Suspended,
};

const PLAN_MAP: Record<string, PlanId> = {
  starter: PlanId.Starter,
  growth: PlanId.Growth,
  pro: PlanId.Pro,
};

export const tenantStatusOf = (value: string): TenantStatus =>
  STATUS_MAP[value] ?? TenantStatus.Suspended;

export const planOf = (value: string): PlanId => PLAN_MAP[value] ?? PlanId.Starter;

/** Settings → Website: a lender's own view of their site. */
export interface SiteSettings {
  slug: string;
  siteUrl: string;
  portalUrl: string;
  customDomain: string | null;
  template: SiteTemplateId;
  content: SiteContent;
  /** The templates this lender may choose from. */
  templates: SiteTemplate[];
}

/** Image types a logo may be stored as, recognised from the file's leading bytes. */
const sniffImageType = (bytes: Buffer): string => {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return 'image/jpeg';
  }

  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF') {
    return 'image/webp';
  }

  if (bytes.subarray(0, 3).toString('latin1') === 'GIF') {
    return 'image/gif';
  }

  return 'application/octet-stream';
};

/**
 * Which lender a public host belongs to, and the public description of that
 * lender's site. Hosts resolve in this order: a domain a tenant brought, the
 * platform root (the platform's own site), then `<slug>.<root>`.
 *
 * With `PLATFORM_ROOT_DOMAIN` unset the API runs single-site: any host that is
 * not a tenant's own domain shows `DEFAULT_TENANT_SLUG`.
 */
@Injectable()
export class SitesService {
  private readonly rootDomain: string | null;
  private readonly siteUrlTemplate: string | null;
  private readonly dashboardUrl: string;
  private readonly apiOrigin: string;
  private readonly defaultSlug: string;
  private domainCache: { at: number; domains: Set<string> } = { at: 0, domains: new Set() };

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
  ) {
    const root = config.get<string>('PLATFORM_ROOT_DOMAIN')?.trim();

    this.rootDomain = root ? normalizeHost(root) : null;
    this.siteUrlTemplate = config.get<string>('SITE_URL_TEMPLATE')?.trim() || null;
    this.dashboardUrl = trimSlash(config.get<string>('DASHBOARD_URL') ?? 'http://localhost:3001');
    this.apiOrigin = trimSlash(config.get<string>('PUBLIC_API_ORIGIN') ?? 'http://localhost:4000');
    this.defaultSlug = config.get<string>('DEFAULT_TENANT_SLUG') ?? 'rfs';
  }

  /** What is served on `host`: the platform's own site, or one lender's. */
  async lookup(host: string): Promise<SiteLookup> {
    const target = classifyHost(host, this.rootDomain);
    const domain = normalizeHost(host).replace(/^www\./, '');
    // A tenant's own domain wins even over the platform root, so the platform
    // can be run on a lender's domain while it has none of its own.
    const owner = await this.prisma.tenant.findUnique({
      where: { customDomain: domain },
      include: { settings: true },
    });

    if (owner) {
      return { kind: 'tenant', site: this.toPublicSite(owner) };
    }

    if (target.kind === 'platform') {
      return { kind: 'platform', portalUrl: this.dashboardUrl };
    }

    const slug = target.kind === 'slug' ? target.slug : this.rootDomain ? null : this.defaultSlug;

    if (!slug) {
      throw new NotFoundException('No site is served on this address');
    }

    return { kind: 'tenant', site: await this.bySlug(slug) };
  }

  async bySlug(slug: string): Promise<PublicSite> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: slug.toLowerCase() },
      include: { settings: true },
    });

    if (!tenant) {
      throw new NotFoundException('No site is served on this address');
    }

    return this.toPublicSite(tenant);
  }

  /** The lender's logo bytes for the public `<img>` route. */
  async logo(slug: string): Promise<{ bytes: Buffer; contentType: string }> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: slug.toLowerCase() },
      select: { logoUrl: true },
    });
    const bytes = await this.storage.tryRead(tenant?.logoUrl, 'tenant logo');

    if (!bytes) {
      throw new NotFoundException('This lender has no logo');
    }

    return { bytes, contentType: sniffImageType(bytes) };
  }

  async settings(tenantId: string): Promise<SiteSettings> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return {
      slug: tenant.slug,
      siteUrl: this.siteUrl(tenant),
      portalUrl: this.portalUrl(tenant.slug),
      customDomain: tenant.customDomain,
      template: resolveSiteTemplate(tenant.slug, tenant.siteTemplate),
      content: parseSiteContent(tenant.siteContent),
      templates: siteTemplatesForTenant(tenant.slug),
    };
  }

  async updateSettings(tenantId: string, input: UpdateSiteInput): Promise<SiteSettings> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { slug: true },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    if (input.template && !canUseSiteTemplate(tenant.slug, input.template)) {
      throw new BadRequestException('That template is not available to your organisation');
    }

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(input.template ? { siteTemplate: input.template } : {}),
        ...(input.content ? { siteContent: input.content } : {}),
      },
    });

    return this.settings(tenantId);
  }

  /** Canonical origin of a tenant's public site. */
  siteUrl(tenant: Pick<Tenant, 'slug' | 'customDomain'>): string {
    if (tenant.customDomain) {
      return `https://${tenant.customDomain}`;
    }

    if (this.siteUrlTemplate) {
      return trimSlash(
        this.siteUrlTemplate
          .replace('{slug}', tenant.slug)
          .replace('{root}', this.rootDomain ?? ''),
      );
    }

    return this.rootDomain ? `https://${tenant.slug}.${this.rootDomain}` : '';
  }

  /** Where a tenant's clients and staff sign in (the tenant-branded login). */
  portalUrl(slug: string): string {
    return `${this.dashboardUrl}/login?tenant=${encodeURIComponent(slug)}`;
  }

  signInMethods(): SiteSignInMethods {
    const smsProvider = this.config.get<string>('SMS_PROVIDER') ?? 'log';
    const production = this.config.get<string>('NODE_ENV') === 'production';

    return {
      email: true,
      // The log transport only writes codes to the API log: fine for
      // development, useless to a real client.
      sms: smsProvider !== 'log' || !production,
      google: Boolean(this.config.get<string>('GOOGLE_CLIENT_ID')),
    };
  }

  /**
   * Whether a browser origin may call the API: the platform root and every
   * subdomain of it, any domain a tenant brought, and (outside production)
   * localhost. Explicit `CORS_ORIGINS` entries are handled by the caller.
   */
  async isAllowedOrigin(origin: string): Promise<boolean> {
    const host = this.hostOf(origin);

    if (!host) {
      return false;
    }

    if (this.rootDomain && (host === this.rootDomain || host.endsWith(`.${this.rootDomain}`))) {
      return true;
    }

    if (
      this.config.get<string>('NODE_ENV') !== 'production' &&
      (host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1')
    ) {
      return true;
    }

    return (await this.tenantDomains()).has(host.replace(/^www\./, ''));
  }

  private hostOf(origin: string): string | null {
    try {
      return new URL(origin).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  private async tenantDomains(): Promise<Set<string>> {
    if (Date.now() - this.domainCache.at > DOMAIN_CACHE_TTL_MS) {
      const rows = await this.prisma.tenant.findMany({
        where: { customDomain: { not: null } },
        select: { customDomain: true },
      });

      this.domainCache = {
        at: Date.now(),
        domains: new Set(rows.flatMap((row) => (row.customDomain ? [row.customDomain] : []))),
      };
    }

    return this.domainCache.domains;
  }

  /** Forget cached tenant domains (after a tenant's domain changes). */
  invalidateDomains(): void {
    this.domainCache = { at: 0, domains: new Set() };
  }

  toPublicSite(tenant: TenantWithSettings): PublicSite {
    const settings = tenant.settings;

    return {
      slug: tenant.slug,
      name: tenant.name,
      short: tenant.short,
      accent: tenant.accent,
      // Versioned by storage key so a replaced logo is not served from cache.
      logoUrl:
        tenant.logoUrl && !/^https?:\/\//i.test(tenant.logoUrl)
          ? `${this.apiOrigin}/api/public/sites/${tenant.slug}/logo?v=${encodeURIComponent(
              tenant.logoUrl.slice(0, 12),
            )}`
          : tenant.logoUrl,
      status: tenantStatusOf(tenant.status),
      template: resolveSiteTemplate(tenant.slug, tenant.siteTemplate),
      content: parseSiteContent(tenant.siteContent),
      legalName: settings?.legalName ?? null,
      licenceNo: settings?.namfisaLicenceNo ?? null,
      contact: {
        phone: settings?.contactPhone ?? null,
        email: settings?.contactEmail ?? null,
        address: settings?.physicalAddress ?? null,
        town: tenant.town,
        website: settings?.website ?? null,
      },
      siteUrl: this.siteUrl(tenant),
      portalUrl: this.portalUrl(tenant.slug),
      signIn: this.signInMethods(),
    };
  }
}
