import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PlanId, TenantStatus, UserStatus } from '@loan-pilot/domain';
import type { Tenant } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import { MailService } from '../mail/mail.service';
import { IdentityService } from './identity.service';
import { OTP_MAX_ATTEMPTS, OtpService } from './otp.service';

const PEPPER = 'test-secret';
const PHONE = '+264812345567';
const EMAIL = 'helena@email.na';
const tenant = { id: 'tenant_1', name: 'Raccoons Financial Services' };
const tenantRow: Tenant = {
  ...tenant,
  slug: 'rfs',
  short: 'RFS',
  accent: '#25397a',
  plan: PlanId.Growth,
  status: TenantStatus.Active,
  town: null,
  logoUrl: null,
  customDomain: null,
  siteTemplate: 'rfs',
  siteContent: {},
  joinedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
};
const hashOf = (destination: string, code: string): string =>
  createHash('sha256').update(`${PEPPER}:${destination}:${code}`).digest('hex');

describe('OtpService', () => {
  const prismaMock = {
    phoneOtp: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    user: { findUnique: jest.fn() },
  };
  const smsMock = { send: jest.fn() };
  const mailMock = { sendSignInCode: jest.fn(), sendClaimCode: jest.fn() };
  const session = { accessToken: 'jwt', user: {} };
  const identityMock = {
    signInVerifiedEmail: jest.fn(),
    signInExisting: jest.fn(),
    provisionClientByPhone: jest.fn(),
  };
  const configMock = { get: (key: string) => (key === 'JWT_SECRET' ? PEPPER : undefined) };

  let service: OtpService;

  beforeEach(async () => {
    jest.resetAllMocks();
    prismaMock.phoneOtp.findMany.mockResolvedValue([]);
    identityMock.signInVerifiedEmail.mockResolvedValue({ ok: true, session });
    identityMock.signInExisting.mockResolvedValue({ ok: true, session });
    identityMock.provisionClientByPhone.mockResolvedValue({ id: 'u1' });
    const moduleRef = await Test.createTestingModule({
      providers: [
        OtpService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: SmsService, useValue: smsMock },
        { provide: MailService, useValue: mailMock },
        { provide: IdentityService, useValue: identityMock },
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();

    service = moduleRef.get(OtpService);
  });

  describe('request', () => {
    it('texts any number on a lender’s page, since new clients can sign up', async () => {
      await service.request(tenant, '081 999 0000');
      expect(smsMock.send).toHaveBeenCalledWith('+264819990000', expect.any(String));
    });

    it('stores only the hash of the code it sends', async () => {
      await service.request(tenant, '081 234 5567');
      const body = String(smsMock.send.mock.calls[0]?.[1]);
      const code = /(\d{6})/.exec(body)?.[1] ?? '';
      const created = prismaMock.phoneOtp.create.mock.calls[0][0].data;

      expect(code).toMatch(/^\d{6}$/);
      expect(created.phone).toBe(PHONE);
      expect(created.codeHash).toBe(hashOf(PHONE, code));
      expect(JSON.stringify(created)).not.toContain(code);
    });

    it('refuses to resend within the cooldown', async () => {
      prismaMock.phoneOtp.findMany.mockResolvedValue([
        { createdAt: new Date(Date.now() - 20_000) },
      ]);
      await service.request(tenant, PHONE);
      expect(smsMock.send).not.toHaveBeenCalled();
    });

    it('caps sends per destination per hour', async () => {
      prismaMock.phoneOtp.findMany.mockResolvedValue(
        Array.from({ length: 5 }, (_unused, index) => ({
          createdAt: new Date(Date.now() - (index + 2) * 5 * 60_000),
        })),
      );
      await service.request(tenant, PHONE);
      expect(smsMock.send).not.toHaveBeenCalled();
    });
  });

  describe('requestByEmail', () => {
    it('emails any address on a lender’s page', async () => {
      await service.requestByEmail(tenant, ' Stranger@Example.com ');
      expect(mailMock.sendSignInCode).toHaveBeenCalledWith(
        'stranger@example.com',
        tenant.name,
        expect.stringMatching(/^\d{6}$/),
      );
      expect(prismaMock.phoneOtp.create.mock.calls[0][0].data.tenant).toEqual({
        connect: { id: tenant.id },
      });
    });

    it('on the plain page, emails only an address that has an account', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);
      await service.requestByEmail(null, 'stranger@example.com');
      expect(mailMock.sendSignInCode).not.toHaveBeenCalled();

      prismaMock.user.findUnique.mockResolvedValue({ status: UserStatus.Active });
      await service.requestByEmail(null, 'ops@loanpilot.na');
      expect(mailMock.sendSignInCode).toHaveBeenCalledWith(
        'ops@loanpilot.na',
        'LoanPilot',
        expect.any(String),
      );
      expect(prismaMock.phoneOtp.create.mock.calls[0][0].data.tenant).toBeUndefined();
    });

    it('never emails a disabled account from the plain page', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ status: UserStatus.Disabled });
      await service.requestByEmail(null, 'gone@example.com');
      expect(mailMock.sendSignInCode).not.toHaveBeenCalled();
    });
  });

  describe('verify', () => {
    const activeOtp = { id: 'otp1', codeHash: hashOf(PHONE, '123456'), attempts: 0 };

    it('rejects when there is no live code (expired or consumed)', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue(null);
      await expect(service.verify(tenant.id, PHONE, '123456')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('counts a wrong guess and rejects it', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue(activeOtp);
      await expect(service.verify(tenant.id, PHONE, '000000')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prismaMock.phoneOtp.update).toHaveBeenCalledWith({
        where: { id: 'otp1' },
        data: { attempts: { increment: 1 } },
      });
    });

    it('locks a code after too many attempts, even for the right code', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue({ ...activeOtp, attempts: OTP_MAX_ATTEMPTS });
      await expect(service.verify(tenant.id, PHONE, '123456')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prismaMock.phoneOtp.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a code consumed concurrently', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue(activeOtp);
      prismaMock.phoneOtp.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.verify(tenant.id, PHONE, '123456')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('signs in the client login for the phone once the code is used up', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue(activeOtp);
      prismaMock.phoneOtp.updateMany.mockResolvedValue({ count: 1 });
      await expect(service.verify(tenant.id, PHONE, '123456')).resolves.toBe(session);
      expect(identityMock.provisionClientByPhone).toHaveBeenCalledWith(tenant.id, PHONE);
    });
  });

  describe('verifyByEmail', () => {
    it('looks the code up under the lender the page named, or none', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue(null);
      await expect(service.verifyByEmail(null, EMAIL, '123456')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prismaMock.phoneOtp.findFirst.mock.calls[0][0].where.tenantId).toBeNull();
    });

    it('hands the verified email to the identity service', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue({
        id: 'otp1',
        codeHash: hashOf(EMAIL, '123456'),
        attempts: 0,
      });
      prismaMock.phoneOtp.updateMany.mockResolvedValue({ count: 1 });
      await service.verifyByEmail(tenantRow, 'Helena@Email.na', '123456');
      expect(identityMock.signInVerifiedEmail).toHaveBeenCalledWith(EMAIL, tenantRow);
    });

    it('turns a refusal into a 401 with the reason', async () => {
      prismaMock.phoneOtp.findFirst.mockResolvedValue({
        id: 'otp1',
        codeHash: hashOf(EMAIL, '123456'),
        attempts: 0,
      });
      prismaMock.phoneOtp.updateMany.mockResolvedValue({ count: 1 });
      identityMock.signInVerifiedEmail.mockResolvedValue({ ok: false, error: 'no_account' });
      await expect(service.verifyByEmail(null, EMAIL, '123456')).rejects.toThrow(
        /no LoanPilot account/,
      );
    });
  });
});
