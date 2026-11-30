import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  ApplicationStatus,
  OPEN_LOAN_STATUSES,
  SYSTEM_ROLE_LABELS,
  SYSTEM_ROLE_PERMISSIONS,
  TenantStatus,
  UserRole,
  UserStatus,
  canUseSiteTemplate,
  resolveSiteTemplate,
  type CreateTenantInput,
  type SessionUser,
  type TenantRow,
  type UpdateTenantInput,
} from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { SitesService, planOf, tenantStatusOf } from '../sites/sites.service';
import { hashToken, newToken } from '../common/tokens';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OPEN_STATUSES = [...OPEN_LOAN_STATUSES];

const TENANT_ROW_INCLUDE = {
  users: {
    where: { role: { in: [UserRole.LenderAdmin, UserRole.LenderStaff] } },
    orderBy: { createdAt: 'asc' },
    select: { name: true, email: true, status: true, role: true },
  },
  _count: {
    select: {
      borrowers: true,
      applications: {
        where: { status: { in: [ApplicationStatus.Pending, ApplicationStatus.Review] } },
      },
    },
  },
} satisfies Prisma.TenantInclude;

type TenantForRow = Prisma.TenantGetPayload<{ include: typeof TENANT_ROW_INCLUDE }>;

export interface TenantCreated {
  tenant: TenantRow;
  /** The administrator's invitation link, shown once in case the email is slow. */
  acceptUrl: string;
}

/**
 * Tenant enrolment and administration for platform operators. Creating a
 * tenant sets up everything a lender needs to start: the two system roles,
 * default fee settings and its first administrator, who is emailed an
 * invitation to set a password.
 */
@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly sites: SitesService,
    private readonly config: ConfigService,
  ) {}

  siteConfig(): { siteUrlPattern: string } {
    return { siteUrlPattern: this.sites.siteUrl({ slug: '{slug}', customDomain: null }) };
  }

  async listTenants(): Promise<TenantRow[]> {
    const [tenants, books] = await Promise.all([
      this.prisma.tenant.findMany({ include: TENANT_ROW_INCLUDE, orderBy: { joinedAt: 'asc' } }),
      this.prisma.loan.groupBy({
        by: ['tenantId'],
        where: { status: { in: OPEN_STATUSES } },
        _count: { _all: true },
        _sum: { balance: true },
      }),
    ]);
    const bookByTenant = new Map(books.map((book) => [book.tenantId, book]));

    return tenants.map((tenant) => {
      const book = bookByTenant.get(tenant.id);

      return this.toRow(tenant, book?._count._all ?? 0, book?._sum.balance ?? 0);
    });
  }

  async createTenant(actor: SessionUser, input: CreateTenantInput): Promise<TenantCreated> {
    if (!canUseSiteTemplate(input.slug, input.template)) {
      throw new ConflictException('That template is not available to this lender');
    }

    const [slugTaken, emailTaken] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { slug: input.slug }, select: { id: true } }),
      this.prisma.user.findUnique({ where: { email: input.adminEmail }, select: { id: true } }),
    ]);

    if (slugTaken) {
      throw new ConflictException(`The address "${input.slug}" is already taken`);
    }

    if (emailTaken) {
      throw new ConflictException('A user with this email already exists');
    }

    const token = newToken();
    const tenantId = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          slug: input.slug,
          name: input.name,
          short: input.short,
          accent: input.accent,
          town: input.town || null,
          plan: input.plan,
          status: TenantStatus.Trial,
          siteTemplate: input.template,
          settings: { create: {} },
        },
      });
      const administrator = await tx.role.create({
        data: {
          tenantId: tenant.id,
          name: SYSTEM_ROLE_LABELS.administrator,
          key: 'administrator',
          isSystem: true,
          permissions: SYSTEM_ROLE_PERMISSIONS.administrator,
        },
      });

      await tx.role.create({
        data: {
          tenantId: tenant.id,
          name: SYSTEM_ROLE_LABELS.staff,
          key: 'staff',
          isSystem: true,
          permissions: SYSTEM_ROLE_PERMISSIONS.staff,
        },
      });
      // A lender can take applications from day one: the public calculator and
      // the apply form price against the default plan.
      await tx.loanProduct.create({
        data: { tenantId: tenant.id, name: 'Standard', interestRate: 0.3, isDefault: true },
      });
      await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: input.adminEmail,
          name: input.adminName,
          role: UserRole.LenderAdmin,
          roleId: administrator.id,
          status: UserStatus.Invited,
          invitedById: actor.id,
          inviteTokenHash: hashToken(token),
          inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
        },
      });

      return tenant.id;
    });
    const acceptUrl = `${this.dashboardUrl()}/invite/accept?token=${token}`;

    await this.mail.sendInvite(input.adminEmail, input.adminName, acceptUrl);

    return { tenant: await this.requireRow(tenantId), acceptUrl };
  }

  async updateTenant(id: string, input: UpdateTenantInput): Promise<TenantRow> {
    const existing = await this.prisma.tenant.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException('Tenant not found');
    }

    if (input.customDomain) {
      const owner = await this.prisma.tenant.findUnique({
        where: { customDomain: input.customDomain },
        select: { id: true },
      });

      if (owner && owner.id !== id) {
        throw new ConflictException('Another lender already uses that domain');
      }
    }

    await this.prisma.tenant.update({
      where: { id },
      data: {
        name: input.name,
        short: input.short,
        accent: input.accent,
        town: input.town,
        plan: input.plan,
        status: input.status,
        customDomain: input.customDomain,
      },
    });
    this.sites.invalidateDomains();

    return this.requireRow(id);
  }

  /** Issue the first administrator a fresh invitation (the old link stops working). */
  async resendAdminInvite(id: string): Promise<{ acceptUrl: string }> {
    const admin = await this.prisma.user.findFirst({
      where: { tenantId: id, role: UserRole.LenderAdmin, status: UserStatus.Invited },
      orderBy: { createdAt: 'asc' },
    });

    if (!admin?.email) {
      throw new NotFoundException('This lender has no pending administrator invitation');
    }

    const token = newToken();

    await this.prisma.user.update({
      where: { id: admin.id },
      data: {
        inviteTokenHash: hashToken(token),
        inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    });
    const acceptUrl = `${this.dashboardUrl()}/invite/accept?token=${token}`;

    await this.mail.sendInvite(admin.email, admin.name, acceptUrl);

    return { acceptUrl };
  }

  private async requireRow(id: string): Promise<TenantRow> {
    const [tenant, book] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id }, include: TENANT_ROW_INCLUDE }),
      this.prisma.loan.aggregate({
        where: { tenantId: id, status: { in: OPEN_STATUSES } },
        _count: { _all: true },
        _sum: { balance: true },
      }),
    ]);

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return this.toRow(tenant, book._count._all, book._sum.balance ?? 0);
  }

  private toRow(tenant: TenantForRow, openLoans: number, bookValue: number): TenantRow {
    const admin = tenant.users.find((user) => user.role === UserRole.LenderAdmin) ?? null;

    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      short: tenant.short,
      accent: tenant.accent,
      town: tenant.town,
      plan: planOf(tenant.plan),
      status: tenantStatusOf(tenant.status),
      template: resolveSiteTemplate(tenant.slug, tenant.siteTemplate),
      customDomain: tenant.customDomain,
      siteUrl: this.sites.siteUrl(tenant),
      joinedAt: tenant.joinedAt.toISOString(),
      staff: tenant.users.length,
      borrowers: tenant._count.borrowers,
      openLoans,
      bookValue,
      pendingApplications: tenant._count.applications,
      admin: admin ? { name: admin.name, email: admin.email ?? '', status: admin.status } : null,
    };
  }

  private dashboardUrl(): string {
    return (this.config.get<string>('DASHBOARD_URL') ?? 'http://localhost:3001').replace(
      /\/+$/,
      '',
    );
  }
}
