import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { Tenant } from '@prisma/client';
import { UserRole, UserStatus, phoneKey } from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import { MailService } from '../mail/mail.service';
import { BORROWER_EMAIL_PROVIDER, borrowerEmailAccountId } from '../common/borrower-identity';
import { AuthService, type LoginResponse } from './auth.service';
import { USER_SESSION_INCLUDE, type UserForSession } from './session';
import { JWT_DEFAULT_SECRET } from './jwt.strategy';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_HOURLY_CAP = 5;
export const OTP_MAX_ATTEMPTS = 5;

const INVALID_CODE = 'That code is incorrect or has expired';

/** Where a sign-in code goes: an E.164 phone key (SMS) or a lower-cased email. */
type Destination = { kind: 'phone'; value: string } | { kind: 'email'; value: string };

/**
 * One-time-code sign-in for borrowers: by SMS (the mobile app) or by email
 * (the web portal). A code is only sent to a number or address the lender
 * already knows — on a borrower or an application — and the request always
 * succeeds silently, so the endpoint can't be used to probe who is a customer.
 * Verifying a code finds or creates the borrower's `User` (role borrower, keyed
 * by tenant + phone, or by tenant + email through an `AuthAccount`) and links
 * it to their `Borrower` record once one exists.
 */
@Injectable()
export class OtpService {
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('JWT_SECRET') ?? JWT_DEFAULT_SECRET;
  }

  async request(tenant: Pick<Tenant, 'id' | 'name'>, rawPhone: string): Promise<void> {
    const phone = phoneKey(rawPhone);

    if (!phone || !(await this.isKnownNumber(tenant.id, phone))) {
      return;
    }

    await this.issueCode(tenant, { kind: 'phone', value: phone });
  }

  async requestByEmail(tenant: Pick<Tenant, 'id' | 'name'>, rawEmail: string): Promise<void> {
    const email = rawEmail.trim().toLowerCase();

    if (!(await this.isKnownEmail(tenant.id, email))) {
      return;
    }

    await this.issueCode(tenant, { kind: 'email', value: email });
  }

  private async issueCode(
    tenant: Pick<Tenant, 'id' | 'name'>,
    destination: Destination,
  ): Promise<void> {
    const now = Date.now();
    const recent = await this.prisma.phoneOtp.findMany({
      where: {
        tenantId: tenant.id,
        [destination.kind]: destination.value,
        createdAt: { gte: new Date(now - 60 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const latest = recent[0];

    if (recent.length >= OTP_HOURLY_CAP) {
      return;
    }

    if (latest && now - latest.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      return;
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');

    await this.prisma.phoneOtp.create({
      data: {
        tenant: { connect: { id: tenant.id } },
        [destination.kind]: destination.value,
        codeHash: this.hash(destination.value, code),
        expiresAt: new Date(now + OTP_TTL_MS),
      },
    });

    if (destination.kind === 'email') {
      await this.mail.sendSignInCode(destination.value, tenant.name, code);

      return;
    }

    await this.sms.send(
      destination.value,
      `${code} is your ${tenant.name} sign-in code. It expires in 5 minutes. Never share it with anyone.`,
    );
  }

  async verify(tenantId: string, rawPhone: string, code: string): Promise<LoginResponse> {
    const phone = phoneKey(rawPhone);

    if (!phone) {
      throw new UnauthorizedException(INVALID_CODE);
    }

    await this.consume(tenantId, { kind: 'phone', value: phone }, code);

    return this.signIn(await this.provisionBorrowerUser(tenantId, phone));
  }

  async verifyByEmail(tenantId: string, rawEmail: string, code: string): Promise<LoginResponse> {
    const email = rawEmail.trim().toLowerCase();

    await this.consume(tenantId, { kind: 'email', value: email }, code);

    return this.signIn(await this.provisionBorrowerUserByEmail(tenantId, email));
  }

  /**
   * Sign a borrower in by an email address a trusted provider has verified
   * (Google). Null when the lender has no borrower or application under that
   * address: being able to prove an email is not being a client.
   */
  async signInVerifiedEmail(tenantId: string, rawEmail: string): Promise<LoginResponse | null> {
    const email = rawEmail.trim().toLowerCase();

    if (!(await this.isKnownEmail(tenantId, email))) {
      return null;
    }

    return this.signIn(await this.provisionBorrowerUserByEmail(tenantId, email));
  }

  private signIn(user: UserForSession): Promise<LoginResponse> {
    if (user.status === UserStatus.Disabled) {
      throw new UnauthorizedException('This account has been disabled');
    }

    return this.auth.issue(user);
  }

  /** Check a code against the latest live one for the destination and use it up. */
  private async consume(tenantId: string, destination: Destination, code: string): Promise<void> {
    const otp = await this.prisma.phoneOtp.findFirst({
      where: {
        tenantId,
        [destination.kind]: destination.value,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) {
      throw new UnauthorizedException(INVALID_CODE);
    }

    if (!this.matches(otp.codeHash, this.hash(destination.value, code))) {
      await this.prisma.phoneOtp.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException(INVALID_CODE);
    }

    // Consume atomically so two concurrent verifies can't both succeed.
    const consumed = await this.prisma.phoneOtp.updateMany({
      where: { id: otp.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });

    if (consumed.count === 0) {
      throw new UnauthorizedException(INVALID_CODE);
    }
  }

  private async isKnownEmail(tenantId: string, email: string): Promise<boolean> {
    const match = { equals: email, mode: 'insensitive' } as const;
    const [borrower, application] = await Promise.all([
      this.prisma.borrower.findFirst({ where: { tenantId, email: match }, select: { id: true } }),
      this.prisma.loanApplication.findFirst({
        where: { tenantId, email: match },
        select: { id: true },
      }),
    ]);

    return Boolean(borrower || application);
  }

  /**
   * The borrower's login for a verified email: the account already linked to
   * their borrower record if there is one, else the one keyed by this address,
   * else a new one.
   */
  private async provisionBorrowerUserByEmail(
    tenantId: string,
    email: string,
  ): Promise<UserForSession> {
    const match = { equals: email, mode: 'insensitive' } as const;
    const accountId = borrowerEmailAccountId(tenantId, email);
    const candidates = await this.prisma.borrower.findMany({
      where: { tenantId, email: match },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        createdAt: true,
        loans: { select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    const recency = (candidate: (typeof candidates)[number]): number =>
      (candidate.loans[0]?.createdAt ?? candidate.createdAt).getTime();
    const borrower = [...candidates].sort((a, b) => recency(b) - recency(a))[0] ?? null;
    const account = { provider: BORROWER_EMAIL_PROVIDER, providerAccountId: accountId };
    const matches = await this.prisma.user.findMany({
      where: {
        tenantId,
        OR: [{ accounts: { some: account } }, ...(borrower ? [{ borrowerId: borrower.id }] : [])],
      },
      include: { ...USER_SESSION_INCLUDE, accounts: true },
    });
    const holdsAccount = (user: (typeof matches)[number]): boolean =>
      user.accounts.some(
        (entry) =>
          entry.provider === BORROWER_EMAIL_PROVIDER && entry.providerAccountId === accountId,
      );
    const borrowerHolder = matches.find((user) => borrower && user.borrowerId === borrower.id);
    const existing = borrowerHolder ?? matches[0] ?? null;

    if (existing) {
      if (existing.role !== UserRole.Borrower) {
        throw new UnauthorizedException(INVALID_CODE);
      }

      return this.prisma.user.update({
        where: { id: existing.id },
        data: {
          lastLoginAt: new Date(),
          ...(!matches.some(holdsAccount) ? { accounts: { create: account } } : {}),
          ...(!existing.borrowerId && borrower && !borrowerHolder
            ? { borrowerId: borrower.id }
            : {}),
        },
        include: USER_SESSION_INCLUDE,
      });
    }

    const application = borrower
      ? null
      : await this.prisma.loanApplication.findFirst({
          where: { tenantId, email: match },
          orderBy: { submittedAt: 'desc' },
          select: { firstName: true, lastName: true },
        });
    const named = borrower ?? application;

    return this.prisma.user.create({
      data: {
        tenantId,
        role: UserRole.Borrower,
        status: UserStatus.Active,
        name: named ? `${named.firstName} ${named.lastName}` : 'Borrower',
        borrowerId: borrower?.id ?? null,
        lastLoginAt: new Date(),
        accounts: { create: account },
      },
      include: USER_SESSION_INCLUDE,
    });
  }

  private async isKnownNumber(tenantId: string, phone: string): Promise<boolean> {
    const [borrower, application] = await Promise.all([
      this.prisma.borrower.findFirst({
        where: { tenantId, phoneKey: phone },
        select: { id: true },
      }),
      this.prisma.loanApplication.findFirst({
        where: { tenantId, phoneKey: phone },
        select: { id: true },
      }),
    ]);

    return Boolean(borrower || application);
  }

  /**
   * The borrower record a phone belongs to. Duplicate borrowers can share a
   * number (legacy imports), so prefer the one with the most recent loan.
   */
  private async borrowerForPhone(tenantId: string, phone: string) {
    const candidates = await this.prisma.borrower.findMany({
      where: { tenantId, phoneKey: phone },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        createdAt: true,
        loans: { select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    const recency = (candidate: (typeof candidates)[number]): number =>
      (candidate.loans[0]?.createdAt ?? candidate.createdAt).getTime();

    return [...candidates].sort((a, b) => recency(b) - recency(a))[0] ?? null;
  }

  private async provisionBorrowerUser(tenantId: string, phone: string): Promise<UserForSession> {
    const borrower = await this.borrowerForPhone(tenantId, phone);
    const matches = await this.prisma.user.findMany({
      where: {
        tenantId,
        OR: [{ phone }, ...(borrower ? [{ borrowerId: borrower.id }] : [])],
      },
      include: USER_SESSION_INCLUDE,
    });
    // A user already linked to the borrower wins over a phone-only match: it is
    // the account that carries the loans (e.g. a portal login created by staff).
    const existing =
      matches.find((user) => borrower && user.borrowerId === borrower.id) ?? matches[0] ?? null;

    if (existing) {
      if (existing.role !== UserRole.Borrower) {
        throw new UnauthorizedException(INVALID_CODE);
      }

      const phoneHolder = matches.find((user) => user.phone === phone);
      const borrowerHolder = matches.find((user) => borrower && user.borrowerId === borrower.id);

      return this.prisma.user.update({
        where: { id: existing.id },
        data: {
          lastLoginAt: new Date(),
          ...(!phoneHolder ? { phone } : {}),
          ...(!existing.borrowerId && borrower && !borrowerHolder
            ? { borrowerId: borrower.id }
            : {}),
        },
        include: USER_SESSION_INCLUDE,
      });
    }

    return this.prisma.user.create({
      data: {
        tenantId,
        phone,
        role: UserRole.Borrower,
        status: UserStatus.Active,
        name: borrower
          ? `${borrower.firstName} ${borrower.lastName}`
          : await this.applicantName(tenantId, phone),
        borrowerId: borrower?.id ?? null,
        lastLoginAt: new Date(),
      },
      include: USER_SESSION_INCLUDE,
    });
  }

  private async applicantName(tenantId: string, phone: string): Promise<string> {
    const application = await this.prisma.loanApplication.findFirst({
      where: { tenantId, phoneKey: phone },
      orderBy: { submittedAt: 'desc' },
      select: { firstName: true, lastName: true },
    });

    return application ? `${application.firstName} ${application.lastName}` : 'Borrower';
  }

  private hash(destination: string, code: string): string {
    return createHash('sha256').update(`${this.pepper}:${destination}:${code}`).digest('hex');
  }

  private matches(storedHex: string, candidateHex: string): boolean {
    const stored = Buffer.from(storedHex, 'hex');
    const candidate = Buffer.from(candidateHex, 'hex');

    return stored.length === candidate.length && timingSafeEqual(stored, candidate);
  }
}
