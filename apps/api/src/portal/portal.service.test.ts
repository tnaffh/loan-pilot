import { Test } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { UserRole, type SessionUser } from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { IdentityService } from '../auth/identity.service';
import { OtpService } from '../auth/otp.service';
import { SitesService } from '../sites/sites.service';
import { PortalService, maskEmail, maskPhone } from './portal.service';

const user: SessionUser = {
  id: 'me',
  email: '',
  phone: null,
  name: '',
  role: UserRole.Borrower,
  tenantId: 't1',
  tenantSlug: 'rfs',
  roleId: null,
  permissions: [],
};
const profile = {
  firstName: 'Selma',
  lastName: 'Nghidinwa',
  idNumber: '90010100123',
  dateOfBirth: '1990-01-01',
  phone: '081 111 2222',
};

describe('masking', () => {
  it('shows enough of a contact to recognise it, and no more', () => {
    expect(maskEmail('helena.k@email.na')).toBe('h•••@e•••.na');
    expect(maskPhone('+264811234567')).toBe('••• ••• 4567');
  });
});

describe('PortalService.saveProfile', () => {
  const tx = {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    borrower: { findUnique: jest.fn() },
    clientProfile: { upsert: jest.fn() },
  };
  const prismaMock = {
    user: { findUnique: jest.fn() },
    borrower: { findMany: jest.fn() },
    loanApplication: { findMany: jest.fn() },
    clientProfile: { findMany: jest.fn() },
    $transaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) => run(tx)),
  };
  const identityMock = { emailsOf: jest.fn() };

  let service: PortalService;

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.user.findUnique.mockResolvedValue({
      borrowerId: null,
      phone: null,
      clientProfile: null,
      borrower: null,
    });
    prismaMock.borrower.findMany.mockResolvedValue([]);
    prismaMock.loanApplication.findMany.mockResolvedValue([]);
    prismaMock.clientProfile.findMany.mockResolvedValue([]);
    identityMock.emailsOf.mockResolvedValue(['selma.new@example.com']);
    tx.user.findUnique.mockResolvedValue({ borrowerId: null, name: '' });
    tx.borrower.findUnique.mockResolvedValue({ firstName: 'Selma', lastName: 'N' });
    tx.user.findFirst.mockResolvedValue(null);
    const moduleRef = await Test.createTestingModule({
      providers: [
        PortalService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: IdentityService, useValue: identityMock },
        { provide: OtpService, useValue: {} },
        { provide: AuthService, useValue: {} },
        { provide: SitesService, useValue: { signInMethods: () => ({ sms: false }) } },
      ],
    }).compile();

    service = moduleRef.get(PortalService);
  });

  it('saves the details of someone the lender has never seen', async () => {
    await service.saveProfile(user, profile);
    expect(tx.clientProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ idNumber: profile.idNumber, phoneKey: '+264811112222' }),
      }),
    );
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'Selma Nghidinwa' } }),
    );
  });

  it('says an account exists when the ID belongs to another client, with contacts masked', async () => {
    prismaMock.borrower.findMany.mockResolvedValue([
      { id: 'b1', email: 'selma@email.na', phoneKey: '+264811112222', user: null },
    ]);

    const error = await service.saveProfile(user, profile).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect(error instanceof ConflictException ? error.getResponse() : null).toMatchObject({
      code: 'account_exists',
      contacts: [
        { channel: 'email', masked: 's•••@e•••.na', available: true },
        { channel: 'phone', masked: '••• ••• 2222', available: false },
      ],
    });
    expect(tx.clientProfile.upsert).not.toHaveBeenCalled();
  });

  it('links a borrower record that carries this login’s own email instead of flagging it', async () => {
    prismaMock.borrower.findMany.mockResolvedValue([
      { id: 'b1', email: 'Selma.New@example.com', phoneKey: null, user: null },
    ]);
    await service.saveProfile(user, profile);
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'me' },
      data: { borrowerId: 'b1', name: 'Selma N' },
    });
  });

  it('flags an application someone else made with the same phone', async () => {
    prismaMock.loanApplication.findMany.mockResolvedValue([
      { email: 'other@example.com', phoneKey: '+264811112222', userId: 'someone' },
    ]);
    await expect(service.saveProfile(user, profile)).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not flag this login’s own earlier application', async () => {
    prismaMock.loanApplication.findMany.mockResolvedValue([
      { email: 'x@example.com', phoneKey: '+264811112222', userId: 'me' },
    ]);
    await expect(service.saveProfile(user, profile)).resolves.toBeDefined();
  });
});

describe('PortalService drafts', () => {
  const prismaMock = {
    applicationDraft: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
    },
  };

  let service: PortalService;

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.applicationDraft.upsert.mockResolvedValue({ step: 2, updatedAt: new Date() });
    const moduleRef = await Test.createTestingModule({
      providers: [
        PortalService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: IdentityService, useValue: {} },
        { provide: OtpService, useValue: {} },
        { provide: AuthService, useValue: {} },
        { provide: SitesService, useValue: { signInMethods: () => ({ sms: false }) } },
      ],
    }).compile();

    service = moduleRef.get(PortalService);
  });

  it('never keeps signatures, consents or the terms version in a draft', async () => {
    await service.saveDraft(user, {
      step: 2,
      data: {
        firstName: 'Selma',
        signature: { dataUrl: 'data:image/png;base64,AAAA' },
        initials: { dataUrl: 'data:image/png;base64,AAAA' },
        consent: true,
        tcAccepted: true,
        tcVersion: 'v1',
      },
    });

    const saved = prismaMock.applicationDraft.upsert.mock.calls[0][0];

    expect(saved.create.data).toEqual({ firstName: 'Selma' });
    expect(saved.create).toMatchObject({ userId: 'me', tenantId: 't1', step: 2 });
  });

  it('reads back nothing for a missing or malformed draft', async () => {
    prismaMock.applicationDraft.findUnique.mockResolvedValue(null);
    await expect(service.draft(user)).resolves.toBeNull();
    prismaMock.applicationDraft.findUnique.mockResolvedValue({
      data: ['x'],
      step: 0,
      updatedAt: new Date(),
    });
    await expect(service.draft(user)).resolves.toBeNull();
  });
});
