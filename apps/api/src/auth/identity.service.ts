import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { Prisma, Tenant } from '@prisma/client';
import {
  TenantStatus,
  UserRole,
  UserStatus,
  type AccountOption,
  type SessionUser,
  type SwitchAccountInput,
} from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import {
  BORROWER_EMAIL_PROVIDER,
  borrowerEmailAccountId,
  emailOfBorrowerAccount,
} from '../common/borrower-identity';
import { AuthService, SUSPENDED_MESSAGE, type LoginResponse } from './auth.service';
import { USER_SESSION_INCLUDE, type UserForSession } from './session';
import type { OAuthProfile } from './google.strategy';

/** Why a verified email could not be signed in; the codes the sign-in page explains. */
export type SignInError =
  | 'no_account'
  | 'account_disabled'
  | 'tenant_suspended'
  | 'domain_not_allowed'
  | 'email_unverified';

export type SignInResult = { ok: true; session: LoginResponse } | { ok: false; error: SignInError };

export const SIGN_IN_ERROR_MESSAGES: Record<SignInError, string> = {
  no_account:
    'There is no LoanPilot account for that email. If you are a client, sign in from your lender’s website.',
  account_disabled: 'This account has been disabled.',
  tenant_suspended: SUSPENDED_MESSAGE,
  domain_not_allowed: 'Sign in with your organisation’s Google account.',
  email_unverified: 'That Google account’s email address is not verified.',
};

const isActiveTenant = (tenant: Pick<Tenant, 'status'> | null): boolean =>
  !tenant || tenant.status !== TenantStatus.Suspended;

/** A client portal that exists for this person, or can be opened (a borrower record carries their email). */
interface ClientOption {
  tenant: Pick<Tenant, 'id' | 'slug' | 'name' | 'status'>;
  userId: string | null;
  email: string | null;
}

/**
 * Who a person is, once they have proved an email address or phone number.
 *
 * Sign-in is one flow for everyone (ADR 0012): the person proves an email (a
 * code, or Google) and this service decides what that makes them. A staff or
 * platform account with that email signs in as staff, unless the person is on
 * another lender's sign-in page; otherwise, on a lender's page, they are that
 * lender's client, and a client login is created if they have none yet. One
 * person can hold several accounts (staff at one lender, client of the same or
 * another); they are tied together by the verified email and the person can
 * switch between them.
 */
@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  /**
   * Sign in a person who has proved control of `email`. `tenant` is the lender
   * whose sign-in page they used, or null on the plain LoanPilot page. `google`
   * is set when Google did the proving.
   */
  async signInVerifiedEmail(
    rawEmail: string,
    tenant: Tenant | null,
    google?: OAuthProfile,
  ): Promise<SignInResult> {
    const email = rawEmail.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      include: USER_SESSION_INCLUDE,
    });
    // An account keyed by this email signs in when no lender is named or it
    // belongs to the lender named. Staff of one lender on another lender's page
    // are there as that lender's client.
    const ownAccount = existing && (!tenant || existing.tenantId === tenant.id) ? existing : null;

    if (ownAccount) {
      if (google && ownAccount.role !== UserRole.Borrower) {
        const result = await this.auth.handleOAuth(google);

        if (!result.ok) {
          return { ok: false, error: this.signInErrorOf(result.error) };
        }

        return { ok: true, session: await this.auth.issue(await this.requireUser(ownAccount.id)) };
      }

      return this.signInExisting(ownAccount);
    }

    if (!tenant) {
      return { ok: false, error: 'no_account' };
    }

    if (google && !google.emailVerified) {
      return { ok: false, error: 'email_unverified' };
    }

    if (!isActiveTenant(tenant)) {
      return { ok: false, error: 'tenant_suspended' };
    }

    return this.signInExisting(await this.provisionClientByEmail(tenant.id, email));
  }

  /** Every email this login has proved: its own address, and client email sign-ins. */
  async emailsOf(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        accounts: { where: { provider: BORROWER_EMAIL_PROVIDER } },
      },
    });

    if (!user) {
      return [];
    }

    const emails = new Set<string>();

    if (user.email) emails.add(user.email.toLowerCase());

    for (const account of user.accounts) {
      emails.add(emailOfBorrowerAccount(account.providerAccountId).toLowerCase());
    }

    return [...emails];
  }

  /** The workspaces the signed-in person can switch to, the current one included. */
  async accounts(current: SessionUser): Promise<AccountOption[]> {
    const emails = await this.emailsOf(current.id);
    const options: AccountOption[] = [];
    const seenUsers = new Set<string>();
    const seenClientTenants = new Set<string>();
    const add = (option: AccountOption): void => {
      if (option.userId && seenUsers.has(option.userId)) return;

      if (option.kind === 'client' && option.tenantSlug) {
        if (seenClientTenants.has(option.tenantSlug)) return;
        seenClientTenants.add(option.tenantSlug);
      }

      if (option.userId) seenUsers.add(option.userId);
      options.push(option);
    };

    const self = await this.requireUser(current.id);

    add(this.optionOf(self, true));

    if (emails.length === 0) {
      return options;
    }

    const staff = await this.prisma.user.findMany({
      where: { email: { in: emails }, status: { not: UserStatus.Disabled } },
      include: USER_SESSION_INCLUDE,
    });

    for (const user of staff) {
      if (isActiveTenant(user.tenant)) add(this.optionOf(user, user.id === current.id));
    }

    for (const client of await this.clientOptions(emails)) {
      add({
        userId: client.userId,
        kind: 'client',
        tenantSlug: client.tenant.slug,
        tenantName: client.tenant.name,
        current: client.userId === current.id,
      });
    }

    return options;
  }

  /** Switch the session to another account the person owns (see `accounts`). */
  async switchAccount(current: SessionUser, input: SwitchAccountInput): Promise<LoginResponse> {
    if (input.userId) {
      const options = await this.accounts(current);

      if (!options.some((option) => option.userId === input.userId)) {
        throw new NotFoundException('That account is not available to you');
      }

      const target = await this.requireUser(input.userId);
      const result = await this.signInExisting(target);

      if (!result.ok) {
        throw new UnauthorizedException(SIGN_IN_ERROR_MESSAGES[result.error]);
      }

      return result.session;
    }

    const emails = await this.emailsOf(current.id);
    const client = (await this.clientOptions(emails)).find(
      (option) => option.tenant.slug === input.tenantSlug,
    );

    if (!client) {
      throw new NotFoundException('That account is not available to you');
    }

    const user = client.userId
      ? await this.requireUser(client.userId)
      : await this.provisionClientByEmail(client.tenant.id, client.email ?? emails[0] ?? '');
    const result = await this.signInExisting(user);

    if (!result.ok) {
      throw new UnauthorizedException(SIGN_IN_ERROR_MESSAGES[result.error]);
    }

    return result.session;
  }

  /**
   * The client login for a verified email at one lender: the login already
   * linked to their borrower record if there is one, else the one keyed by this
   * address, else a new one. A new login has no name and no borrower: the
   * portal asks for their details before they apply.
   */
  async provisionClientByEmail(tenantId: string, rawEmail: string): Promise<UserForSession> {
    const email = rawEmail.trim().toLowerCase();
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
        role: UserRole.Borrower,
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
      return this.prisma.user.update({
        where: { id: existing.id },
        data: {
          lastLoginAt: new Date(),
          ...(!matches.some(holdsAccount) ? { accounts: { create: account } } : {}),
          ...(!existing.borrowerId && borrower && !borrowerHolder
            ? { borrowerId: borrower.id }
            : {}),
          ...(!existing.name && borrower
            ? { name: `${borrower.firstName} ${borrower.lastName}` }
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
        name: named ? `${named.firstName} ${named.lastName}` : '',
        borrowerId: borrower?.id ?? null,
        lastLoginAt: new Date(),
        accounts: { create: account },
      },
      include: USER_SESSION_INCLUDE,
    });
  }

  /**
   * The client login for a verified phone at one lender (SMS codes, mobile app):
   * the one linked to their borrower record, else the one keyed by the phone,
   * else a new one. Never a staff account.
   */
  async provisionClientByPhone(tenantId: string, phone: string): Promise<UserForSession> {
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
        throw new UnauthorizedException('That code is incorrect or has expired');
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

    const application = borrower
      ? null
      : await this.prisma.loanApplication.findFirst({
          where: { tenantId, phoneKey: phone },
          orderBy: { submittedAt: 'desc' },
          select: { firstName: true, lastName: true },
        });
    const named = borrower ?? application;

    return this.prisma.user.create({
      data: {
        tenantId,
        phone,
        role: UserRole.Borrower,
        status: UserStatus.Active,
        name: named ? `${named.firstName} ${named.lastName}` : '',
        borrowerId: borrower?.id ?? null,
        lastLoginAt: new Date(),
      },
      include: USER_SESSION_INCLUDE,
    });
  }

  /** Issue a session for a resolved login, applying the account and lender checks. */
  async signInExisting(user: UserForSession): Promise<SignInResult> {
    if (user.status === UserStatus.Disabled) {
      return { ok: false, error: 'account_disabled' };
    }

    if (!isActiveTenant(user.tenant)) {
      return { ok: false, error: 'tenant_suspended' };
    }

    const refreshed = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        // Proving the invited email is as good as following the invitation link.
        ...(user.status === UserStatus.Invited
          ? { status: UserStatus.Active, inviteTokenHash: null, inviteExpiresAt: null }
          : {}),
      },
      include: USER_SESSION_INCLUDE,
    });

    return { ok: true, session: await this.auth.issue(refreshed) };
  }

  /**
   * Client portals for these emails: client logins keyed by them, plus lenders
   * with a borrower record or application under one of them that has no login
   * yet. Suspended lenders are left out.
   */
  private async clientOptions(emails: string[]): Promise<ClientOption[]> {
    if (emails.length === 0) {
      return [];
    }

    const tenantSelect = { id: true, slug: true, name: true, status: true } as const;
    const logins = await this.prisma.user.findMany({
      where: {
        role: UserRole.Borrower,
        status: { not: UserStatus.Disabled },
        OR: emails.map((email) => ({
          accounts: {
            some: {
              provider: BORROWER_EMAIL_PROVIDER,
              providerAccountId: { endsWith: `:${email}` },
            },
          },
        })),
      },
      select: { id: true, tenant: { select: tenantSelect }, accounts: true },
    });
    const anyEmail: Prisma.StringFilter[] = emails.map((email) => ({
      equals: email,
      mode: 'insensitive',
    }));
    const [borrowers, applications] = await Promise.all([
      this.prisma.borrower.findMany({
        where: { OR: anyEmail.map((email) => ({ email })) },
        select: { email: true, tenant: { select: tenantSelect } },
      }),
      this.prisma.loanApplication.findMany({
        where: { OR: anyEmail.map((email) => ({ email })) },
        select: { email: true, tenant: { select: tenantSelect } },
      }),
    ]);
    const options: ClientOption[] = [];

    for (const login of logins) {
      if (login.tenant && isActiveTenant(login.tenant)) {
        const key = login.accounts.find((entry) => entry.provider === BORROWER_EMAIL_PROVIDER);

        options.push({
          tenant: login.tenant,
          userId: login.id,
          email: key ? emailOfBorrowerAccount(key.providerAccountId) : null,
        });
      }
    }

    for (const record of [...borrowers, ...applications]) {
      if (
        isActiveTenant(record.tenant) &&
        !options.some((option) => option.tenant.id === record.tenant.id)
      ) {
        options.push({ tenant: record.tenant, userId: null, email: record.email.toLowerCase() });
      }
    }

    return options;
  }

  private optionOf(user: UserForSession, current: boolean): AccountOption {
    const kind =
      user.role === UserRole.Platform
        ? 'platform'
        : user.role === UserRole.Borrower
          ? 'client'
          : 'staff';

    return {
      userId: user.id,
      kind,
      tenantSlug: user.tenant?.slug ?? null,
      tenantName: user.tenant?.name ?? null,
      current,
    };
  }

  private signInErrorOf(error: string): SignInError {
    const known: Record<string, SignInError> = {
      domain_not_allowed: 'domain_not_allowed',
      account_disabled: 'account_disabled',
      tenant_suspended: 'tenant_suspended',
    };

    return known[error] ?? 'no_account';
  }

  private async requireUser(id: string): Promise<UserForSession> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: USER_SESSION_INCLUDE,
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    return user;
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
}
