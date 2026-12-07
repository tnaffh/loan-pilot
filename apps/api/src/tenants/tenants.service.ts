import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Tenant } from '@prisma/client';
import {
  TenantStatus,
  tenantBrandingSchema,
  type SessionUser,
  type TenantBranding,
} from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  findBySlug(slug: string): Promise<Tenant | null> {
    return this.prisma.tenant.findUnique({ where: { slug } });
  }

  /** White-label branding for the authenticated user's tenant; null for platform operators. */
  async brandingForUser(user: SessionUser): Promise<TenantBranding | null> {
    if (!user.tenantId) {
      return null;
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      select: { slug: true, name: true, short: true, accent: true, plan: true },
    });

    return tenant ? tenantBrandingSchema.parse(tenant) : null;
  }

  /**
   * Resolve the tenant that an unauthenticated request (the public apply form,
   * a borrower asking for a sign-in code) belongs to. Tenant sites name their
   * lender in the `x-tenant` header; a request without one falls back to
   * `DEFAULT_TENANT_SLUG` (the mobile app, and single-site installs). A
   * suspended lender takes no new applications and signs nobody in.
   */
  async resolveForPublicRequest(slug?: string): Promise<Tenant> {
    const targetSlug = (slug ?? this.config.get<string>('DEFAULT_TENANT_SLUG') ?? 'rfs')
      .trim()
      .toLowerCase();
    const tenant = await this.findBySlug(targetSlug);

    if (!tenant) {
      throw new NotFoundException(`Unknown tenant "${targetSlug}"`);
    }

    if (tenant.status === TenantStatus.Suspended) {
      throw new ForbiddenException('This lender is not available right now');
    }

    return tenant;
  }

  /** Refuse work for a suspended lender (sessions are also ended by the JWT strategy). */
  async assertActive(tenantId: string): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { status: true },
    });

    if (!tenant || tenant.status === TenantStatus.Suspended) {
      throw new ForbiddenException('This lender is not available right now');
    }
  }
}
