import { Test } from '@nestjs/testing';
import type { Tenant } from '@prisma/client';
import { PlanId, TenantStatus, UserRole, UserStatus } from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { IdentityService } from './identity.service';
import type { OAuthProfile } from './google.strategy';

const EMAIL = 'new.person@example.com';
const lender = (id: string, slug: string, status = TenantStatus.Active): Tenant => ({
  id,
  slug,
  name: slug.toUpperCase(),
  short: slug.slice(0, 2).toUpperCase(),
  accent: '#25397a',
  plan: PlanId.Starter,
  status,
  town: null,
  logoUrl: null,
  customDomain: null,
  siteTemplate: 'trust',
  siteContent: {},
  joinedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
});
const rfs = lender('t_rfs', 'rfs');
const kala = lender('t_kala', 'kala');

const login = (overrides: Record<string, unknown>) => ({
  id: 'u1',
  email: null,
  phone: null,
  name: '',
  role: UserRole.Borrower,
  status: UserStatus.Active,
  tenantId: rfs.id,
  tenant: rfs,
  borrowerId: null,
  roleId: null,
  customRole: null,
  ...overrides,
});

describe('IdentityService.signInVerifiedEmail', () => {
  const prismaMock = {
    user: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    borrower: { findMany: jest.fn() },
    loanApplication: { findFirst: jest.fn() },
  };
  const authMock = {
    issue: jest.fn(),
    handleOAuth: jest.fn(),
  };

  let service: IdentityService;

  beforeEach(async () => {
    jest.resetAllMocks();
    prismaMock.borrower.findMany.mockResolvedValue([]);
    prismaMock.user.findMany.mockResolvedValue([]);
    prismaMock.loanApplication.findFirst.mockResolvedValue(null);
    prismaMock.user.update.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve(login({ id: where.id })),
    );
    prismaMock.user.create.mockImplementation(() => Promise.resolve(login({ id: 'new' })));
    authMock.issue.mockImplementation((user: { id: string }) =>
      Promise.resolve({ accessToken: `jwt-${user.id}`, user }),
    );
    const moduleRef = await Test.createTestingModule({
      providers: [
        IdentityService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: AuthService, useValue: authMock },
      ],
    }).compile();

    service = moduleRef.get(IdentityService);
  });

  it('creates a client account for a new email on a lender’s page', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const result = await service.signInVerifiedEmail(EMAIL, rfs);

    expect(result.ok).toBe(true);
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: rfs.id,
          role: UserRole.Borrower,
          name: '',
          borrowerId: null,
          accounts: { create: { provider: 'email', providerAccountId: `t_rfs:${EMAIL}` } },
        }),
      }),
    );
  });

  it('refuses an unknown email on the plain page: there is no lender to join', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    await expect(service.signInVerifiedEmail(EMAIL, null)).resolves.toEqual({
      ok: false,
      error: 'no_account',
    });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it('signs staff in as staff on their own lender’s page and on the plain page', async () => {
    const staff = login({ id: 'staff1', role: UserRole.LenderAdmin, email: EMAIL });

    prismaMock.user.findUnique.mockResolvedValue(staff);
    await expect(service.signInVerifiedEmail(EMAIL, rfs)).resolves.toMatchObject({
      ok: true,
      session: { accessToken: 'jwt-staff1' },
    });
    await expect(service.signInVerifiedEmail(EMAIL, null)).resolves.toMatchObject({
      ok: true,
      session: { accessToken: 'jwt-staff1' },
    });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it('makes staff of one lender a client on another lender’s page', async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      login({ id: 'staff1', role: UserRole.LenderAdmin, email: EMAIL }),
    );
    await service.signInVerifiedEmail(EMAIL, kala);
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tenantId: kala.id }) }),
    );
  });

  it('activates an invited staff member who proves their email', async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      login({ id: 'staff1', role: UserRole.LenderStaff, email: EMAIL, status: UserStatus.Invited }),
    );
    await service.signInVerifiedEmail(EMAIL, null);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: UserStatus.Active, inviteTokenHash: null }),
      }),
    );
  });

  it('refuses disabled accounts and suspended lenders', async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      login({ role: UserRole.LenderStaff, email: EMAIL, status: UserStatus.Disabled }),
    );
    await expect(service.signInVerifiedEmail(EMAIL, rfs)).resolves.toEqual({
      ok: false,
      error: 'account_disabled',
    });

    prismaMock.user.findUnique.mockResolvedValue(null);
    await expect(
      service.signInVerifiedEmail(EMAIL, lender('t_x', 'x', TenantStatus.Suspended)),
    ).resolves.toEqual({ ok: false, error: 'tenant_suspended' });
  });

  it('needs a verified Google email before creating a client account', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const google: OAuthProfile = {
      provider: 'google',
      providerAccountId: 'g1',
      email: EMAIL,
      name: 'New Person',
      emailVerified: false,
    };

    await expect(service.signInVerifiedEmail(EMAIL, rfs, google)).resolves.toEqual({
      ok: false,
      error: 'email_unverified',
    });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it('reuses the login already linked to the borrower with that email', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.borrower.findMany.mockResolvedValue([
      { id: 'b1', firstName: 'Helena', lastName: 'Kapenda', createdAt: new Date(), loans: [] },
    ]);
    prismaMock.user.findMany.mockResolvedValue([
      { ...login({ id: 'phone-login', borrowerId: 'b1' }), accounts: [] },
    ]);
    const result = await service.signInVerifiedEmail(EMAIL, rfs);

    expect(result).toMatchObject({ ok: true, session: { accessToken: 'jwt-phone-login' } });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(prismaMock.user.update.mock.calls[0][0].data.accounts).toEqual({
      create: { provider: 'email', providerAccountId: `t_rfs:${EMAIL}` },
    });
  });
});
