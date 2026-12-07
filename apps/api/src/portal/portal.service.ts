import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, type Tenant } from '@prisma/client';
import {
  UserRole,
  isPlaceholderId,
  phoneKey,
  DRAFT_EXCLUDED_KEYS,
  type AccountExistsError,
  type ApplicationDraftInput,
  type ApplicationDraftView,
  type ClaimContact,
  type ClaimRequestInput,
  type ClaimVerifyInput,
  type ClientProfileInput,
  type PortalMe,
  type SessionUser,
} from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { requireTenantId } from '../common/tenant';
import { BORROWER_EMAIL_PROVIDER, borrowerEmailAccountId } from '../common/borrower-identity';
import { AuthService, type LoginResponse } from '../auth/auth.service';
import { IdentityService } from '../auth/identity.service';
import { OtpService, type CodeDestination } from '../auth/otp.service';
import { SitesService } from '../sites/sites.service';
import { USER_SESSION_INCLUDE } from '../auth/session';

/** Something already on record for the same person: whose contacts can prove it. */
type Match =
  | { kind: 'borrower'; id: string; email: string | null; phoneKey: string | null }
  | { kind: 'application'; email: string | null; phoneKey: string | null }
  | { kind: 'login'; userId: string; emails: string[]; phoneKey: string | null };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "helena.k@email.na" → "h•••@e•••.na": enough to recognise, not enough to learn. */
export const maskEmail = (email: string): string => {
  const [local = '', domain = ''] = email.split('@');
  const labels = domain.split('.');
  const tld = labels.length > 1 ? labels[labels.length - 1] : '';

  return `${local.slice(0, 1)}•••@${(labels[0] ?? '').slice(0, 1)}•••${tld ? `.${tld}` : ''}`;
};

/** "+264811234567" → "••• ••• 4567". */
export const maskPhone = (phone: string): string => `••• ••• ${phone.replace(/\D/g, '').slice(-4)}`;

/**
 * The client portal's own data: what a client told us at sign-up, and joining
 * a new login to an account the same person already has (ADR 0012).
 *
 * A client signs up with an email (or phone) we have just verified, then gives
 * their name, ID number, date of birth and phone. If those match a borrower,
 * an application or another login at the same lender that is not already
 * theirs, they are told an account exists and offered a code sent to the
 * contact on file for it. Verifying that code joins the two: the new email
 * becomes another way into the existing account.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly otp: OtpService,
    private readonly auth: AuthService,
    private readonly sites: SitesService,
  ) {}

  async me(user: SessionUser): Promise<PortalMe> {
    const login = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { clientProfile: true, borrower: true },
    });

    if (!login) {
      throw new UnauthorizedException();
    }

    const emails = await this.identity.emailsOf(user.id);
    const profile = login.clientProfile;
    const borrower = login.borrower;

    return {
      needsProfile: !profile && !borrower,
      profile: profile
        ? {
            firstName: profile.firstName,
            lastName: profile.lastName,
            idNumber: profile.idNumber,
            dateOfBirth: profile.dateOfBirth,
            phone: profile.phone,
          }
        : null,
      email: emails[0] ?? null,
      phone: login.phone,
      borrower: borrower
        ? {
            firstName: borrower.firstName,
            lastName: borrower.lastName,
            idNumber: isPlaceholderId(borrower.idNumber) ? '' : borrower.idNumber,
            phone: borrower.phone,
            email: borrower.email,
          }
        : null,
    };
  }

  /**
   * Save a client's sign-up details. A borrower record that is already theirs
   * (same email or phone as this login) is linked instead of flagged; anything
   * else on record for the same ID number or phone is a 409 `account_exists`.
   */
  async saveProfile(user: SessionUser, input: ClientProfileInput): Promise<PortalMe> {
    const tenantId = requireTenantId(user);
    const key = phoneKey(input.phone);
    const { mine, other } = await this.findMatches(user, input.idNumber, key);

    if (other) {
      throw new ConflictException(await this.accountExists(other));
    }

    await this.prisma.$transaction(async (tx) => {
      await this.linkBorrowerIfFree(tx, user.id, mine);
      await this.upsertProfile(tx, user.id, tenantId, input, key);
    });

    return this.me(user);
  }

  /** Send a code to the chosen contact on the account these details belong to. */
  async requestClaim(user: SessionUser, input: ClaimRequestInput): Promise<void> {
    const tenant = await this.tenantOf(user);
    const destination = await this.claimDestination(user, input);

    await this.otp.issueCode(tenant, destination, 'claim');
  }

  /**
   * Verify the code sent to the existing account's contact and join the logins.
   * When another login already owns that account, this login's email moves to
   * it and the session switches to it; otherwise the account's contact (and
   * borrower record) are added to this login.
   */
  async verifyClaim(user: SessionUser, input: ClaimVerifyInput): Promise<LoginResponse> {
    const tenantId = requireTenantId(user);
    const { other } = await this.findMatches(user, input.idNumber, phoneKey(input.phone));

    if (!other) {
      throw new NotFoundException('There is no other account with these details');
    }

    const destination = this.destinationFor(other, input.channel);

    await this.otp.consume(tenantId, destination, input.code);

    const holder = await this.holderOf(tenantId, other, destination);
    const targetId = await this.prisma.$transaction(async (tx) => {
      if (holder && holder !== user.id) {
        await this.mergeInto(tx, user.id, holder, other);

        return holder;
      }

      await this.addIdentity(tx, user.id, tenantId, destination);
      await this.linkBorrowerIfFree(tx, user.id, other.kind === 'borrower' ? other : null);

      const key = phoneKey(input.phone);
      const login = await tx.user.findUnique({
        where: { id: user.id },
        select: { borrowerId: true, clientProfile: { select: { id: true } } },
      });

      // Linked to a borrower now, so the profile is not needed for the gate;
      // keep what they typed for prefilling their next application.
      if (!login?.borrowerId && !login?.clientProfile) {
        const existingProfile = await tx.clientProfile.findUnique({
          where: { tenantId_idNumber: { tenantId, idNumber: input.idNumber } },
          select: { userId: true },
        });

        if (!existingProfile) {
          const names = await tx.loanApplication.findFirst({
            where: { tenantId, idNumber: input.idNumber },
            orderBy: { submittedAt: 'desc' },
            select: { firstName: true, lastName: true, dateOfBirth: true },
          });

          if (names) {
            await this.upsertProfile(
              tx,
              user.id,
              tenantId,
              {
                firstName: names.firstName,
                lastName: names.lastName,
                idNumber: input.idNumber,
                dateOfBirth: names.dateOfBirth,
                phone: input.phone,
              },
              key,
            );
          }
        }
      }

      return user.id;
    });

    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      include: USER_SESSION_INCLUDE,
    });

    if (!target) {
      throw new UnauthorizedException();
    }

    return this.auth.issue(target);
  }

  // ----- drafts ------------------------------------------------------------------

  async draft(user: SessionUser): Promise<ApplicationDraftView | null> {
    const draft = await this.prisma.applicationDraft.findUnique({ where: { userId: user.id } });

    if (
      !draft ||
      typeof draft.data !== 'object' ||
      draft.data === null ||
      Array.isArray(draft.data)
    ) {
      return null;
    }

    return {
      data: Object.fromEntries(Object.entries(draft.data)),
      step: draft.step,
      updatedAt: draft.updatedAt.toISOString(),
    };
  }

  /** Save the client's unfinished application, without signatures or consents. */
  async saveDraft(user: SessionUser, input: ApplicationDraftInput): Promise<ApplicationDraftView> {
    const tenantId = requireTenantId(user);
    const excluded: ReadonlySet<string> = new Set(DRAFT_EXCLUDED_KEYS);
    const data: Prisma.InputJsonObject = JSON.parse(
      JSON.stringify(
        Object.fromEntries(Object.entries(input.data).filter(([key]) => !excluded.has(key))),
      ),
    );
    const draft = await this.prisma.applicationDraft.upsert({
      where: { userId: user.id },
      create: { userId: user.id, tenantId, data, step: input.step },
      update: { data, step: input.step },
    });

    return { data, step: draft.step, updatedAt: draft.updatedAt.toISOString() };
  }

  async discardDraft(user: SessionUser): Promise<void> {
    await this.prisma.applicationDraft.deleteMany({ where: { userId: user.id } });
  }

  // ----- matching -------------------------------------------------------------

  /**
   * What is on record at this lender for the same ID number or phone: the
   * borrower record that is already this person's (`mine`), and the first thing
   * that is not (`other`). Placeholder ID numbers from imports never match.
   */
  private async findMatches(
    user: SessionUser,
    idNumber: string,
    key: string | null,
  ): Promise<{ mine: Extract<Match, { kind: 'borrower' }> | null; other: Match | null }> {
    const tenantId = requireTenantId(user);
    const id = idNumber.trim();
    const byId = id && !isPlaceholderId(id) ? [{ idNumber: id }] : [];
    const byPhone = key ? [{ phoneKey: key }] : [];
    const either = [...byId, ...byPhone];

    if (either.length === 0) {
      return { mine: null, other: null };
    }

    const [login, emails, borrowers, applications, profiles] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: user.id },
        select: { borrowerId: true, phone: true },
      }),
      this.identity.emailsOf(user.id),
      this.prisma.borrower.findMany({
        where: { tenantId, OR: either },
        select: { id: true, email: true, phoneKey: true, user: { select: { id: true } } },
      }),
      this.prisma.loanApplication.findMany({
        where: { tenantId, OR: either },
        select: { email: true, phoneKey: true, userId: true },
        orderBy: { submittedAt: 'desc' },
      }),
      this.prisma.clientProfile.findMany({
        where: { tenantId, userId: { not: user.id }, OR: either },
        select: {
          userId: true,
          user: {
            select: {
              phone: true,
              accounts: { where: { provider: BORROWER_EMAIL_PROVIDER } },
            },
          },
        },
      }),
    ]);
    const myEmails = new Set(emails);
    const ownsContact = (email: string | null, phone: string | null): boolean =>
      Boolean(email && myEmails.has(email.toLowerCase())) ||
      Boolean(phone && login?.phone && phone === login.phone);

    const mineBorrower =
      borrowers.find(
        (borrower) =>
          borrower.id === login?.borrowerId ||
          ((!borrower.user || borrower.user.id === user.id) &&
            ownsContact(borrower.email, borrower.phoneKey)),
      ) ?? null;
    const otherBorrower = borrowers.find((borrower) => borrower.id !== mineBorrower?.id);
    const otherApplication = applications.find(
      (application) =>
        application.userId !== user.id && !ownsContact(application.email, application.phoneKey),
    );
    const otherProfile = profiles[0];

    const other: Match | null = otherBorrower
      ? {
          kind: 'borrower',
          id: otherBorrower.id,
          email: otherBorrower.email || null,
          phoneKey: otherBorrower.phoneKey,
        }
      : otherApplication
        ? {
            kind: 'application',
            email: otherApplication.email || null,
            phoneKey: otherApplication.phoneKey,
          }
        : otherProfile
          ? {
              kind: 'login',
              userId: otherProfile.userId,
              emails: otherProfile.user.accounts.map((account) =>
                account.providerAccountId.slice(account.providerAccountId.indexOf(':') + 1),
              ),
              phoneKey: otherProfile.user.phone,
            }
          : null;

    return {
      mine: mineBorrower
        ? {
            kind: 'borrower',
            id: mineBorrower.id,
            email: mineBorrower.email || null,
            phoneKey: mineBorrower.phoneKey,
          }
        : null,
      // A borrower that is already this person's is never "someone else", even
      // if an older application by the same person also matches.
      other: other && mineBorrower && other.kind === 'application' ? null : other,
    };
  }

  /** The 409 body: the contacts on the existing account, masked. */
  private async accountExists(match: Match): Promise<AccountExistsError> {
    return {
      code: 'account_exists',
      message:
        'An account already exists for these details. Sign in the way you did before, or confirm it’s you with a code sent to the contact on that account.',
      contacts: this.contactsOf(match),
    };
  }

  private contactsOf(match: Match): ClaimContact[] {
    const smsAvailable = this.sites.signInMethods().sms;
    const email = match.kind === 'login' ? (match.emails[0] ?? null) : match.email;
    const contacts: ClaimContact[] = [];

    if (email && EMAIL_PATTERN.test(email)) {
      contacts.push({ channel: 'email', masked: maskEmail(email), available: true });
    }

    if (match.phoneKey) {
      contacts.push({
        channel: 'phone',
        masked: maskPhone(match.phoneKey),
        available: smsAvailable,
      });
    }

    return contacts;
  }

  private destinationFor(match: Match, channel: 'email' | 'phone'): CodeDestination {
    const email = match.kind === 'login' ? (match.emails[0] ?? null) : match.email;

    if (channel === 'email' && email && EMAIL_PATTERN.test(email)) {
      return { kind: 'email', value: email.toLowerCase() };
    }

    if (channel === 'phone' && match.phoneKey && this.sites.signInMethods().sms) {
      return { kind: 'phone', value: match.phoneKey };
    }

    throw new BadRequestException('We cannot send a code that way for this account');
  }

  private async claimDestination(
    user: SessionUser,
    input: ClaimRequestInput,
  ): Promise<CodeDestination> {
    const { other } = await this.findMatches(user, input.idNumber, phoneKey(input.phone));

    if (!other) {
      throw new NotFoundException('There is no other account with these details');
    }

    return this.destinationFor(other, input.channel);
  }

  // ----- joining logins ---------------------------------------------------------

  /** The client login that already owns a verified contact or the matched borrower. */
  private async holderOf(
    tenantId: string,
    match: Match,
    destination: CodeDestination,
  ): Promise<string | null> {
    if (match.kind === 'login') {
      return match.userId;
    }

    const identity: Prisma.UserWhereInput =
      destination.kind === 'email'
        ? {
            OR: [
              {
                accounts: {
                  some: {
                    provider: BORROWER_EMAIL_PROVIDER,
                    providerAccountId: borrowerEmailAccountId(tenantId, destination.value),
                  },
                },
              },
              { email: destination.value },
            ],
          }
        : { phone: destination.value };
    const holders = await this.prisma.user.findMany({
      where: {
        tenantId,
        role: UserRole.Borrower,
        OR: [identity, ...(match.kind === 'borrower' ? [{ borrowerId: match.id }] : [])],
      },
      select: { id: true, borrowerId: true },
    });
    const byBorrower =
      match.kind === 'borrower' ? holders.find((holder) => holder.borrowerId === match.id) : null;

    return (byBorrower ?? holders[0])?.id ?? null;
  }

  /** Move this (new) login's sign-ins and applications onto `holderId`, then remove it. */
  private async mergeInto(
    tx: Prisma.TransactionClient,
    fromId: string,
    holderId: string,
    match: Match,
  ): Promise<void> {
    const [from, holder] = await Promise.all([
      tx.user.findUnique({ where: { id: fromId }, select: { phone: true } }),
      tx.user.findUnique({ where: { id: holderId }, select: { phone: true, borrowerId: true } }),
    ]);

    await tx.authAccount.updateMany({
      where: { userId: fromId, provider: BORROWER_EMAIL_PROVIDER },
      data: { userId: holderId },
    });
    await tx.loanApplication.updateMany({ where: { userId: fromId }, data: { userId: holderId } });
    await tx.clientProfile.deleteMany({ where: { userId: fromId } });

    if (from?.phone) {
      await tx.user.update({ where: { id: fromId }, data: { phone: null } });

      if (!holder?.phone) {
        await tx.user.update({ where: { id: holderId }, data: { phone: from.phone } });
      }
    }

    await tx.user.delete({ where: { id: fromId } });

    if (match.kind === 'borrower' && !holder?.borrowerId) {
      const taken = await tx.user.findFirst({
        where: { borrowerId: match.id },
        select: { id: true },
      });

      if (!taken) {
        await tx.user.update({ where: { id: holderId }, data: { borrowerId: match.id } });
      }
    }
  }

  /** Add a contact this person has just proved as another way into their login. */
  private async addIdentity(
    tx: Prisma.TransactionClient,
    userId: string,
    tenantId: string,
    destination: CodeDestination,
  ): Promise<void> {
    if (destination.kind === 'email') {
      const providerAccountId = borrowerEmailAccountId(tenantId, destination.value);
      const existing = await tx.authAccount.findUnique({
        where: {
          provider_providerAccountId: { provider: BORROWER_EMAIL_PROVIDER, providerAccountId },
        },
      });

      if (!existing) {
        await tx.authAccount.create({
          data: { userId, provider: BORROWER_EMAIL_PROVIDER, providerAccountId },
        });
      }

      return;
    }

    const taken = await tx.user.findFirst({
      where: { tenantId, phone: destination.value },
      select: { id: true },
    });

    if (!taken) {
      await tx.user.update({ where: { id: userId }, data: { phone: destination.value } });
    }
  }

  private async linkBorrowerIfFree(
    tx: Prisma.TransactionClient,
    userId: string,
    borrower: { id: string } | null,
  ): Promise<void> {
    if (!borrower) return;

    const [login, taken, record] = await Promise.all([
      tx.user.findUnique({ where: { id: userId }, select: { borrowerId: true, name: true } }),
      tx.user.findFirst({ where: { borrowerId: borrower.id }, select: { id: true } }),
      tx.borrower.findUnique({
        where: { id: borrower.id },
        select: { firstName: true, lastName: true },
      }),
    ]);

    if (!login?.borrowerId && !taken) {
      await tx.user.update({
        where: { id: userId },
        data: {
          borrowerId: borrower.id,
          // A brand-new login has no name yet; the lender's record has one.
          ...(!login?.name && record ? { name: `${record.firstName} ${record.lastName}` } : {}),
        },
      });
    }
  }

  private async upsertProfile(
    tx: Prisma.TransactionClient,
    userId: string,
    tenantId: string,
    input: ClientProfileInput,
    key: string | null,
  ): Promise<void> {
    const data = {
      firstName: input.firstName,
      lastName: input.lastName,
      idNumber: input.idNumber.trim(),
      dateOfBirth: input.dateOfBirth,
      phone: input.phone,
      phoneKey: key,
    };

    try {
      await tx.clientProfile.upsert({
        where: { userId },
        create: { userId, tenantId, ...data },
        update: data,
      });
    } catch (error) {
      // Two sign-ups with the same ID number at the same moment: the second is
      // a duplicate exactly as if it had come a minute later.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: 'account_exists',
          message: 'An account already exists for these details.',
          contacts: [],
        });
      }

      throw error;
    }

    await tx.user.update({
      where: { id: userId },
      data: { name: `${input.firstName} ${input.lastName}` },
    });
  }

  private async tenantOf(user: SessionUser): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: requireTenantId(user) } });

    if (!tenant) {
      throw new UnauthorizedException();
    }

    return tenant;
  }
}
