import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { LoanApplication, Prisma } from '@prisma/client';
import {
  ApplicationStatus,
  DocumentKind,
  LoanType,
  assessAffordability,
  buildApplicationActivity,
  isPlaceholderId,
  phoneKey,
  toCents,
  type ActivityEvent,
  type CreateApplicationInput,
  type FeeSettings,
  type UpdateApplicationStatusInput,
} from '@loan-pilot/domain';
import { PrismaService } from '../prisma/prisma.service';
import { LoansService } from '../loans/loans.service';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../documents/storage.service';
import { decodeDataUrl } from '../documents/data-url';
import { BORROWER_EMAIL_PROVIDER, emailOfBorrowerAccount } from '../common/borrower-identity';
import { AgreementsService } from '../agreements/agreements.service';

/** A handwriting image persisted to storage, ready to be recorded as a Document. */
interface SavedImage {
  key: string;
  sizeBytes: number;
}

export type ApplicationWithReferences = Prisma.LoanApplicationGetPayload<{
  include: { references: true };
}>;

export type ApplicationWithDetail = Prisma.LoanApplicationGetPayload<{
  include: { references: true; documents: true };
}>;

/** A document with its storage key resolved to an openable URL (null when the
 * URL could not be signed — see {@link StorageService.safeAccessUrl}). */
type ResolvedDocument = Omit<ApplicationWithDetail['documents'][number], 'url'> & {
  url: string | null;
};

/** An existing borrower whose ID number matches the application — surfaced at
 * review so the reviewer sees a returning borrower before approving (approval
 * links to them automatically via the upsert in {@link LoansService}). */
export interface MatchedBorrower {
  id: string;
  firstName: string;
  lastName: string;
  idNumber: string;
  loanCount: number;
}

export type ApplicationDetail = Omit<ApplicationWithDetail, 'documents'> & {
  documents: ResolvedDocument[];
  activity: ActivityEvent[];
  existingBorrower: MatchedBorrower | null;
};

export interface ApplicationDecision {
  application: LoanApplication;
  loanId: string | null;
}

/** Public pricing config for the marketing calculators: the active rate per loan
 * type (null falls back to the loan type's standard rate) plus the tenant's fee
 * settings, so the client can gross loans up exactly as {@link LoansService} does. */
/** An application as its applicant sees it in the mobile app (money in cents). */
export interface BorrowerApplicationView {
  id: string;
  status: string;
  type: string;
  amount: number;
  termMonths: number;
  quotedTotal: number;
  quotedInstalment: number;
  affordability: string;
  submittedAt: Date;
  decidedAt: Date | null;
  declineReason: string | null;
}

export interface PricingConfig {
  rates: Record<LoanType, number | null>;
  feeSettings: FeeSettings;
}

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly loans: LoansService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly agreements: AgreementsService,
  ) {}

  /**
   * The active interest rate per loan type and the fee settings for a tenant,
   * used by the public loan calculators so their estimate matches the quote a
   * borrower actually receives.
   */
  async pricingConfig(tenantId: string): Promise<PricingConfig> {
    const resolveRate = async (type: LoanType): Promise<number | null> => {
      const product = await this.settings.resolveProduct(tenantId, undefined, type);

      return product?.interestRate ?? null;
    };

    const [feeSettings, payday, business, collateral] = await Promise.all([
      this.settings.resolveFeeSettings(tenantId),
      resolveRate(LoanType.Payday),
      resolveRate(LoanType.Business),
      resolveRate(LoanType.Collateral),
    ]);
    // An exhaustive literal so a new LoanType is a compile error here, not a gap.
    const rates: Record<LoanType, number | null> = {
      [LoanType.Payday]: payday,
      [LoanType.Business]: business,
      [LoanType.Collateral]: collateral,
    };

    return { rates, feeSettings };
  }

  /**
   * Price the requested loan and assess affordability, then persist the
   * application (with its references, postal address, and captured signature)
   * under the resolved tenant. Serves both the public apply site and in-branch
   * dashboard capture — both submit the same shape, including the inline
   * signature data-URL and terms acceptance.
   */
  /** Remove a client's saved, unfinished application (after they submit it). */
  async discardDraft(userId: string): Promise<void> {
    await this.prisma.applicationDraft.deleteMany({ where: { userId } });
  }

  /** `userId` is the client login applying; omitted for staff-captured applications. */
  async create(
    tenantId: string,
    input: CreateApplicationInput,
    userId?: string,
  ): Promise<LoanApplication> {
    const principalCents = toCents(input.amount);
    const monthlyIncomeCents = toCents(input.monthlyIncome);

    const loanQuote = await this.loans.priceQuote(tenantId, {
      principalCents,
      termMonths: input.termMonths,
      type: input.loanType,
    });

    const assessment = assessAffordability({
      monthlyIncomeCents,
      instalmentCents: loanQuote.instalmentCents,
    });

    // Persist the captured signature and initials images to storage first (an
    // external side effect, outside the DB transaction). An orphaned file on a
    // later DB failure is harmless; a missing file for a committed row would not be.
    const [signature, initials] = await Promise.all([
      this.saveHandwriting(input.signature.dataUrl, 'signature.png'),
      this.saveHandwriting(input.initials.dataUrl, 'initials.png'),
    ]);

    // A postal address distinct from the residential one; omitted (null) when
    // the applicant marks it the same, in which case approval reuses residential.
    const postal = input.postalSameAsResidential ? null : input.postalAddress;

    const data: Prisma.LoanApplicationCreateInput = {
      tenant: { connect: { id: tenantId } },
      ...(userId ? { user: { connect: { id: userId } } } : {}),
      firstName: input.firstName,
      lastName: input.lastName,
      idNumber: input.idNumber,
      dateOfBirth: input.dateOfBirth,
      phone: input.phone,
      phoneKey: phoneKey(input.phone),
      email: input.email,
      addrStreet: input.address.street,
      addrSuburb: input.address.suburb || null,
      addrCity: input.address.city,
      addrRegion: input.address.region || null,
      addrCountry: input.address.country,
      postalStreet: postal?.street || null,
      postalSuburb: postal?.suburb || null,
      postalCity: postal?.city || null,
      postalRegion: postal?.region || null,
      postalCountry: postal?.country || null,
      maritalStatus: input.maritalStatus || null,
      gender: input.gender || null,
      type: input.loanType,
      amount: principalCents,
      termMonths: input.termMonths,
      purpose: input.purpose || null,
      purposeCategory: input.purposeCategory ?? null,
      collateralItem: input.collateral?.item || null,
      collateralIdentifier: input.collateral?.identifier || null,
      collateralDescription: input.collateral?.description || null,
      collateralCondition: input.collateral?.condition || null,
      collateralValue:
        input.collateral?.estimatedValue != null ? toCents(input.collateral.estimatedValue) : null,
      declaredIncome: monthlyIncomeCents,
      employmentType: input.employmentType,
      employer: input.employer,
      employerPhone: input.employerPhone || null,
      employerAddress: input.employerAddress || null,
      employeeNo: input.employeeNo || null,
      occupation: input.occupation,
      bankName: input.bankAccount.bankName,
      bankAccountNumber: input.bankAccount.accountNumber,
      bankBranchName: input.bankAccount.branchName || null,
      bankBranchCode: input.bankAccount.branchCode || null,
      bankAccountHolder: input.bankAccount.accountHolderName,
      accountType: input.bankAccount.accountType,
      quotedTotal: loanQuote.totalCents,
      quotedInstalment: loanQuote.instalmentCents,
      affordabilityRatio: assessment.ratio,
      affordability: assessment.result,
      tcVersion: input.tcVersion,
      tcAcceptedAt: new Date(),
      references: {
        create: input.references.map((reference) => ({
          name: reference.name,
          phone: reference.phone,
        })),
      },
    };

    return this.prisma.$transaction(async (tx) => {
      const application = await tx.loanApplication.create({ data });
      const handwritingDocument = (kind: DocumentKind, saved: SavedImage, fileName: string) =>
        tx.document.create({
          data: {
            application: { connect: { id: application.id } },
            kind,
            url: saved.key,
            fileName,
            mimeType: 'image/png',
            sizeBytes: saved.sizeBytes,
          },
        });
      const signatureDocument = await handwritingDocument(
        DocumentKind.Signature,
        signature,
        'signature.png',
      );
      const initialsDocument = await handwritingDocument(
        DocumentKind.Initials,
        initials,
        'initials.png',
      );

      return tx.loanApplication.update({
        where: { id: application.id },
        data: {
          signatureDocumentId: signatureDocument.id,
          initialsDocumentId: initialsDocument.id,
        },
      });
    });
  }

  /** Decode a PNG handwriting (signature / initials) data-URL and persist it via the storage driver. */
  private async saveHandwriting(dataUrl: string, fileName: string): Promise<SavedImage> {
    const buffer = decodeDataUrl(dataUrl);
    const { key } = await this.storage.save({
      buffer,
      contentType: 'image/png',
      originalName: fileName,
    });

    return { key, sizeBytes: buffer.length };
  }

  /**
   * A borrower login's own applications: matched on the phone or email they
   * signed in with and, once linked, their borrower's ID number (covers an application
   * made from a different number).
   */
  async findForBorrowerUser(tenantId: string, userId: string): Promise<BorrowerApplicationView[]> {
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        phone: true,
        borrower: { select: { idNumber: true } },
        accounts: { where: { provider: BORROWER_EMAIL_PROVIDER } },
      },
    });
    const matchers: Prisma.LoanApplicationWhereInput[] = [{ userId }];

    if (account?.phone) matchers.push({ phoneKey: account.phone });

    for (const entry of account?.accounts ?? []) {
      matchers.push({
        email: { equals: emailOfBorrowerAccount(entry.providerAccountId), mode: 'insensitive' },
      });
    }

    if (account?.borrower?.idNumber) matchers.push({ idNumber: account.borrower.idNumber });

    return this.prisma.loanApplication.findMany({
      where: { tenantId, OR: matchers },
      orderBy: { submittedAt: 'desc' },
      select: {
        id: true,
        status: true,
        type: true,
        amount: true,
        termMonths: true,
        quotedTotal: true,
        quotedInstalment: true,
        affordability: true,
        submittedAt: true,
        decidedAt: true,
        declineReason: true,
      },
    });
  }

  findAllForTenant(tenantId: string): Promise<ApplicationWithReferences[]> {
    return this.prisma.loanApplication.findMany({
      where: { tenantId },
      include: { references: true },
      orderBy: { submittedAt: 'desc' },
    });
  }

  /** Full application for the review sheet/detail, with a derived activity timeline. */
  async findOneForTenant(tenantId: string, id: string): Promise<ApplicationDetail> {
    const application = await this.prisma.loanApplication.findFirst({
      where: { id, tenantId },
      include: { references: true, documents: { orderBy: { uploadedAt: 'desc' } } },
    });

    if (!application) {
      throw new NotFoundException('Application not found');
    }

    // Resolve each document's storage key to a browser-openable URL. URL signing
    // can fail (e.g. GCS perms) — degrade that document to a null URL rather than
    // failing the whole detail request.
    const documents = await Promise.all(
      application.documents.map(async (document) => ({
        ...document,
        url: await this.storage.safeAccessUrl(document.url),
      })),
    );

    return {
      ...application,
      documents,
      activity: buildApplicationActivity(application),
      existingBorrower: await this.matchExistingBorrower(tenantId, application.idNumber),
    };
  }

  /**
   * Find a borrower in the tenant whose ID number matches the application, so
   * the review sheet can flag a returning borrower. Placeholder/blank IDs never
   * match (they aren't real identifiers), avoiding false positives.
   */
  private async matchExistingBorrower(
    tenantId: string,
    idNumber: string,
  ): Promise<MatchedBorrower | null> {
    if (!idNumber || isPlaceholderId(idNumber)) {
      return null;
    }

    const borrower = await this.prisma.borrower.findFirst({
      where: { tenantId, idNumber },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        idNumber: true,
        _count: { select: { loans: true } },
      },
    });

    if (!borrower) {
      return null;
    }

    return {
      id: borrower.id,
      firstName: borrower.firstName,
      lastName: borrower.lastName,
      idNumber: borrower.idNumber,
      loanCount: borrower._count.loans,
    };
  }

  /**
   * Move an application along its lifecycle. Approval creates the borrower (if
   * new) and disburses the quoted loan atomically with the status change;
   * Review is a triage step; Decline records the reason.
   */
  async updateStatus(
    tenantId: string,
    id: string,
    input: UpdateApplicationStatusInput,
  ): Promise<ApplicationDecision> {
    const decision = await this.prisma.$transaction(async (tx) => {
      const application = await tx.loanApplication.findFirst({ where: { id, tenantId } });

      if (!application) {
        throw new NotFoundException('Application not found');
      }

      if (
        application.status === ApplicationStatus.Approved ||
        application.status === ApplicationStatus.Declined
      ) {
        throw new ConflictException('This application has already been decided');
      }

      const loan =
        input.status === ApplicationStatus.Approved
          ? await this.loans.createForApplication(tx, application)
          : null;

      const updated = await tx.loanApplication.update({
        where: { id },
        data: {
          status: input.status,
          decidedAt: new Date(),
          declineReason: input.status === ApplicationStatus.Declined ? input.reason || null : null,
        },
      });

      return { application: updated, loanId: loan?.id ?? null };
    });

    // On approval, generate the signed agreement and email the borrower a copy —
    // AFTER the transaction commits, so a PDF/storage/mail failure never rolls
    // back the disbursement (staff can regenerate from the loan page).
    if (decision.loanId) {
      const loanId = decision.loanId;

      try {
        await this.agreements.generateForLoan(tenantId, loanId);
        await this.agreements.emailToBorrower(tenantId, loanId);
      } catch (error) {
        this.logger.error(
          `Failed to generate/email agreement for loan ${loanId}`,
          error instanceof Error ? error.stack : String(error),
        );
      }

      // Collateral loans additionally get a signed collateral (pledge) agreement.
      // Separate try/catch so a collateral-PDF failure can't affect the loan
      // agreement or the committed disbursement.
      if (decision.application.type === LoanType.Collateral) {
        try {
          await this.agreements.generateCollateralForLoan(tenantId, loanId);
          await this.agreements.emailCollateralToBorrower(tenantId, loanId);
        } catch (error) {
          this.logger.error(
            `Failed to generate/email collateral agreement for loan ${loanId}`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    }

    return decision;
  }
}
