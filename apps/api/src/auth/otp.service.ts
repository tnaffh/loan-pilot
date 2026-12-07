import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { Tenant } from '@prisma/client';
import { UserStatus, phoneKey } from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import { MailService } from '../mail/mail.service';
import type { LoginResponse } from './auth.service';
import { IdentityService, SIGN_IN_ERROR_MESSAGES } from './identity.service';
import { JWT_DEFAULT_SECRET } from './jwt.strategy';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_HOURLY_CAP = 5;
export const OTP_MAX_ATTEMPTS = 5;

const INVALID_CODE = 'That code is incorrect or has expired';

/** Where a code goes: an E.164 phone key (SMS) or a lower-cased email. */
export type CodeDestination = { kind: 'phone'; value: string } | { kind: 'email'; value: string };

/** What a code is for, which decides the message it arrives in. */
export type CodePurpose = 'sign_in' | 'claim';

/**
 * One-time codes: sign-in by email (everyone) or SMS (clients, mobile app), and
 * the "prove this existing account is yours" codes of the client portal.
 *
 * A request always succeeds silently. On a lender's sign-in page a code goes to
 * any address or number — a new person gets an account when they verify it
 * (ADR 0012) — and on the plain page only to an address that has an account.
 * Codes are six digits, stored only as a peppered hash, single use, valid five
 * minutes, five attempts, at most one a minute and five an hour per destination.
 */
@Injectable()
export class OtpService {
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
    private readonly mail: MailService,
    private readonly identity: IdentityService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('JWT_SECRET') ?? JWT_DEFAULT_SECRET;
  }

  /** SMS sign-in code to a client of `tenant` (mobile app). */
  async request(tenant: Pick<Tenant, 'id' | 'name'>, rawPhone: string): Promise<void> {
    const phone = phoneKey(rawPhone);

    if (!phone) {
      return;
    }

    await this.issueCode(tenant, { kind: 'phone', value: phone }, 'sign_in');
  }

  /**
   * Email sign-in code. With a lender (their sign-in page) any address gets one;
   * without, only an address that already has an account, since there is no
   * lender to create a client account with.
   */
  async requestByEmail(
    tenant: Pick<Tenant, 'id' | 'name'> | null,
    rawEmail: string,
  ): Promise<void> {
    const email = rawEmail.trim().toLowerCase();

    if (!tenant && !(await this.hasAccount(email))) {
      return;
    }

    await this.issueCode(tenant, { kind: 'email', value: email }, 'sign_in');
  }

  async verify(tenantId: string, rawPhone: string, code: string): Promise<LoginResponse> {
    const phone = phoneKey(rawPhone);

    if (!phone) {
      throw new UnauthorizedException(INVALID_CODE);
    }

    await this.consume(tenantId, { kind: 'phone', value: phone }, code);
    const result = await this.identity.signInExisting(
      await this.identity.provisionClientByPhone(tenantId, phone),
    );

    if (!result.ok) {
      throw new UnauthorizedException(SIGN_IN_ERROR_MESSAGES[result.error]);
    }

    return result.session;
  }

  async verifyByEmail(
    tenant: Tenant | null,
    rawEmail: string,
    code: string,
  ): Promise<LoginResponse> {
    const email = rawEmail.trim().toLowerCase();

    await this.consume(tenant?.id ?? null, { kind: 'email', value: email }, code);
    const result = await this.identity.signInVerifiedEmail(email, tenant);

    if (!result.ok) {
      throw new UnauthorizedException(SIGN_IN_ERROR_MESSAGES[result.error]);
    }

    return result.session;
  }

  /** Issue a code to a destination, within the per-destination limits. */
  async issueCode(
    tenant: Pick<Tenant, 'id' | 'name'> | null,
    destination: CodeDestination,
    purpose: CodePurpose,
  ): Promise<void> {
    const now = Date.now();
    const recent = await this.prisma.phoneOtp.findMany({
      where: {
        tenantId: tenant?.id ?? null,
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
        ...(tenant ? { tenant: { connect: { id: tenant.id } } } : {}),
        [destination.kind]: destination.value,
        codeHash: this.hash(destination.value, code),
        expiresAt: new Date(now + OTP_TTL_MS),
      },
    });
    const sender = tenant?.name ?? 'LoanPilot';

    if (destination.kind === 'email') {
      await (purpose === 'claim'
        ? this.mail.sendClaimCode(destination.value, sender, code)
        : this.mail.sendSignInCode(destination.value, sender, code));

      return;
    }

    await this.sms.send(
      destination.value,
      purpose === 'claim'
        ? `${code} is your code to confirm it's you and connect a new sign-in to your ${sender} account. If this wasn't you, ignore this message.`
        : `${code} is your ${sender} sign-in code. It expires in 5 minutes. Never share it with anyone.`,
    );
  }

  /** Check a code against the latest live one for the destination and use it up. */
  async consume(
    tenantId: string | null,
    destination: CodeDestination,
    code: string,
  ): Promise<void> {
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

  /** Whether an email has an account that can sign in without naming a lender. */
  private async hasAccount(email: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { status: true, role: true },
    });

    return Boolean(user && user.status !== UserStatus.Disabled);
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
