import { z } from 'zod';
import {
  ApplicationStatus,
  CollexiaStatus,
  DocumentKind,
  EmploymentType,
  ExpenseKind,
  InterestMethod,
  LoanPurpose,
  LoanStatus,
  LoanType,
  PaymentMethod,
  PlanId,
  RenewalBasis,
  UserRole,
  UserStatus,
} from './enums';
import { isManualFieldKey } from './reports';
import { isSupportingDocumentKind } from './application-steps';
import {
  ageOnDate,
  isAdult,
  isPlausibleId,
  isPlausiblePhone,
  isPngDataUrl,
  parseNamibianId,
} from './identity';
import { MAX_FINANCE_CHARGE_RATE, MAX_TERM_MONTHS } from './loan-math';
import {
  MAX_AMORTISED_TERM_MONTHS,
  MAX_ANNUAL_RATE,
  MAX_RENEWAL_GRACE_DAYS,
} from './interest-methods';
import { isPermission, type Permission } from './permissions';
import { TERMS_VERSION } from './terms';

/** Upper bound on the inline base64 signature payload (~1.9 MB decoded). */
const MAX_SIGNATURE_DATA_URL_LENGTH = 2_600_000;

/**
 * A captured handwriting image (signature or initials) as a normalized PNG
 * data-URL — the single shape the signature pad emits, whether drawn or
 * photographed. `requiredMessage` names the missing thing in the form error.
 */
const handwritingImageSchema = (requiredMessage: string) =>
  z.object({
    dataUrl: z
      .string()
      .max(MAX_SIGNATURE_DATA_URL_LENGTH, 'Image is too large')
      .refine(isPngDataUrl, requiredMessage),
  });

export const signatureImageSchema = handwritingImageSchema('A signature is required');
export const initialsImageSchema = handwritingImageSchema('Initials are required');
export type HandwritingImageInput = z.infer<typeof signatureImageSchema>;

/** A personal reference, as required by the loan agreement (minimum one). */
export const referenceSchema = z.object({
  name: z.string().min(2, 'Reference name is required'),
  phone: z
    .string()
    .min(6, 'Reference phone is required')
    .refine(isPlausiblePhone, 'Enter a valid phone number'),
});
export type ReferenceInput = z.infer<typeof referenceSchema>;

/**
 * Full bank-account details. A borrower may hold several of these (with one
 * active); an application captures the one the applicant submits.
 */
export const bankAccountSchema = z.object({
  bankName: z.string().min(1, 'Bank name is required'),
  accountNumber: z.string().min(4, 'A valid account number is required'),
  branchName: z.string().max(120).optional().or(z.literal('')),
  branchCode: z.string().max(40).optional().or(z.literal('')),
  accountHolderName: z.string().min(1, 'Account holder name is required'),
  accountType: z.string().min(1, 'Account type is required'),
});
export type BankAccountInput = z.infer<typeof bankAccountSchema>;

/** A structured postal/residential address. Borrowers may hold several (one active). */
export const addressSchema = z.object({
  label: z.string().max(40).optional().or(z.literal('')),
  street: z.string().min(3, 'Street address is required'),
  suburb: z.string().max(120).optional().or(z.literal('')),
  city: z.string().min(1, 'City is required'),
  region: z.string().max(120).optional().or(z.literal('')),
  country: z.string().min(1).default('Namibia'),
});
export type AddressInput = z.infer<typeof addressSchema>;

/**
 * A fully-optional address — every field may be blank. Used for the postal
 * address, which is rarely captured; nothing here is required, so an empty or
 * partial postal address never blocks a submission.
 */
export const optionalAddressSchema = z.object({
  label: z.string().max(40).optional().or(z.literal('')),
  street: z.string().max(200).optional().or(z.literal('')),
  suburb: z.string().max(120).optional().or(z.literal('')),
  city: z.string().max(120).optional().or(z.literal('')),
  region: z.string().max(120).optional().or(z.literal('')),
  country: z.string().max(120).optional().or(z.literal('')),
});
export type OptionalAddressInput = z.infer<typeof optionalAddressSchema>;

/** Namibia's 14 administrative regions, for region dropdowns. */
export const NAMIBIAN_REGIONS = [
  'Erongo',
  'Hardap',
  'Karas',
  'Kavango East',
  'Kavango West',
  'Khomas',
  'Kunene',
  'Ohangwena',
  'Omaheke',
  'Omusati',
  'Oshana',
  'Oshikoto',
  'Otjozondjupa',
  'Zambezi',
] as const;

/**
 * The pledged asset for a collateral loan. All fields are loose so a
 * non-collateral application (which omits this object) always validates; the
 * required-when-collateral rule is enforced in `createApplicationSchema`'s
 * refinement. `estimatedValue` is major N$ and converted to cents server-side.
 */
export const collateralItemSchema = z.object({
  item: z.string().max(120).optional().or(z.literal('')),
  identifier: z.string().max(120).optional().or(z.literal('')),
  description: z.string().max(500).optional().or(z.literal('')),
  condition: z.string().max(120).optional().or(z.literal('')),
  estimatedValue: z.coerce.number().min(0).optional(),
});
export type CollateralItemInput = z.infer<typeof collateralItemSchema>;

/**
 * Curated gender options. Stored as a free string on the borrower (imported
 * registers carry their own casing), but new capture is restricted to these.
 */
export const GENDER_OPTIONS = ['Male', 'Female', 'Other'] as const;

/**
 * The public loan-application payload. Monetary values are submitted in
 * major Namibian Dollar units and converted to cents server-side.
 */
export const createApplicationSchema = z
  .object({
    // Step 1 — the loan
    loanType: z.nativeEnum(LoanType),
    amount: z.coerce.number().int().min(500, 'Minimum amount is N$ 500').max(500000),
    termMonths: z.coerce.number().int().min(1).max(MAX_TERM_MONTHS),
    purpose: z.string().max(280).optional().or(z.literal('')),
    // The NAMFISA purpose category (Part 7.3 of the quarterly return). Carried
    // onto the loan at approval; `purpose` above stays the borrower's own wording.
    purposeCategory: z.nativeEnum(LoanPurpose).optional(),
    // The pledged asset — only meaningful for collateral loans (required-when-
    // collateral is enforced in the refinement below). Left undefined otherwise.
    collateral: collateralItemSchema.optional(),

    // Step 2 — personal
    firstName: z.string().min(1, 'First name is required'),
    lastName: z.string().min(1, 'Surname is required'),
    idNumber: z
      .string()
      .min(6, 'A valid ID or passport number is required')
      .refine(isPlausibleId, 'Enter a valid Namibian ID or passport number'),
    dateOfBirth: z
      .string()
      .min(1, 'Date of birth is required')
      .refine((value) => ageOnDate(value) !== null, 'Enter a valid date of birth')
      .refine((value) => isAdult(value), 'Applicant must be at least 18 years old'),
    phone: z
      .string()
      .min(6, 'A contact number is required')
      .refine(isPlausiblePhone, 'Enter a valid phone number'),
    email: z.string().email('A valid email is required'),
    address: addressSchema,
    // Postal address, distinct from the residential one above. Fully optional —
    // rarely used, so it never blocks a submission. `postalSameAsResidential`
    // (default true) simply hides the fields and reuses the residential address.
    postalSameAsResidential: z.boolean().optional(),
    postalAddress: optionalAddressSchema.optional(),
    maritalStatus: z.string().optional().or(z.literal('')),
    // Required by the NAMFISA return's gender splits (Parts 15 and 7.2), which
    // cannot be derived — a Namibian ID encodes only the date of birth.
    gender: z.enum(GENDER_OPTIONS).optional(),

    // Step 3 — employment & bank
    employmentType: z.nativeEnum(EmploymentType),
    employer: z.string().min(1, 'Employer is required'),
    employerPhone: z.string().max(40).optional().or(z.literal('')),
    employerAddress: z.string().max(200).optional().or(z.literal('')),
    employeeNo: z.string().max(60).optional().or(z.literal('')),
    occupation: z.string().min(1, 'Occupation is required'),
    monthlyIncome: z.coerce.number().int().min(1, 'Monthly income is required'),
    bankAccount: bankAccountSchema,

    // Step 4 — references & consent
    references: z.array(referenceSchema).min(1, 'At least one reference is required').max(4),
    consent: z.literal(true, {
      errorMap: () => ({ message: 'You must agree to the terms to continue' }),
    }),

    // Step 5 — review & sign. The applicant reads the full NAMFISA-approved terms,
    // agrees to them, signs, and initials. `tcVersion` pins which wording was
    // accepted; the signature and initials are normalized PNG data-URLs (drawn or
    // photographed), stored server-side and embedded into the generated agreement
    // PDF — the signature on the signing page, the initials on every other page.
    tcAccepted: z.literal(true, {
      errorMap: () => ({ message: 'You must read and agree to the Terms & Conditions' }),
    }),
    tcVersion: z.string().min(1, 'Missing terms version'),
    signature: signatureImageSchema,
    initials: initialsImageSchema,
  })
  .superRefine((value, ctx) => {
    // When the ID is a Namibian national ID, its encoded birth date must agree
    // with the supplied date of birth. Passports carry no such data, so skip.
    const parsed = parseNamibianId(value.idNumber);

    if (parsed.isNamibianId && parsed.dateOfBirth && parsed.dateOfBirth !== value.dateOfBirth) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dateOfBirth'],
        message: 'Date of birth does not match the ID number',
      });
    }

    // The accepted terms version must match the current wording; a mismatch means
    // the applicant read stale terms (e.g. a cached form) and must re-read.
    if (value.tcVersion !== TERMS_VERSION) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tcVersion'],
        message: 'The terms have been updated — please re-read and agree',
      });
    }

    // Collateral loans must describe the pledged asset. (Photos are gated in the
    // form, outside zod, like the required supporting-document uploads.)
    if (value.loanType === LoanType.Collateral) {
      const collateral = value.collateral;

      if (!collateral?.item) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['collateral', 'item'],
          message: 'Describe what is being put up as collateral',
        });
      }

      if (!collateral?.identifier) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['collateral', 'identifier'],
          message: 'A serial number, registration or other identifier is required',
        });
      }

      if (!collateral?.description) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['collateral', 'description'],
          message: 'A brief description is required',
        });
      }

      if (!collateral?.condition) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['collateral', 'condition'],
          message: 'The condition of the item is required',
        });
      }
    }
  });
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;

/** Credentials for the authenticated dashboard (used from Phase 2). */
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** A new password — shared minimum used by invite-accept and reset. */
const passwordField = z.string().min(8, 'Password must be at least 8 characters');

/** A single known permission key (validated against the fixed catalog). */
const permissionSchema = z.custom<Permission>(
  (value) => typeof value === 'string' && isPermission(value),
  'Unknown permission',
);

/**
 * Invite a user. Lender admins assign a tenant `roleId`; platform operators
 * assign `role: Platform` (no roleId). The API re-validates that the actor may
 * assign the chosen role/roleId and that it belongs to their tenant.
 */
export const inviteUserSchema = z.object({
  name: z.string().min(1, 'A name is required'),
  email: z.string().email('A valid email is required'),
  roleId: z.string().min(1).optional(),
  role: z.nativeEnum(UserRole).optional(),
});
export type InviteUserInput = z.infer<typeof inviteUserSchema>;

/** Update a user's name, assigned role, and/or status. */
export const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  roleId: z.string().min(1).optional(),
  status: z.nativeEnum(UserStatus).optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

/** Create or edit a custom role: a name plus a set of catalog permissions. */
export const createRoleSchema = z.object({
  name: z.string().min(1, 'A role name is required').max(60),
  permissions: z.array(permissionSchema).default([]),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = createRoleSchema.partial();
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

/** Accept an invitation by setting an initial password. */
export const acceptInviteSchema = z.object({
  token: z.string().min(10),
  password: passwordField,
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

/** Change your own password while signed in. */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Your current password is required'),
  newPassword: passwordField,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** Request a password-reset email. */
export const forgotPasswordSchema = z.object({
  email: z.string().email('A valid email is required'),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/**
 * Borrower sign-in, step 1: ask for a one-time code, sent by SMS to `phone`
 * (the mobile app) or by email to `email` (the web portal). Exactly one is given.
 */
const otpDestinationShape = {
  phone: z
    .string()
    .min(6, 'Enter your phone number')
    .refine(isPlausiblePhone, 'Enter a valid phone number')
    .optional(),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').optional(),
};

const hasOneDestination = (value: { phone?: string; email?: string }): boolean =>
  Boolean(value.phone) !== Boolean(value.email);

export const otpRequestSchema = z
  .object(otpDestinationShape)
  .refine(hasOneDestination, { message: 'Enter a phone number or an email address' });
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;

/** Borrower sign-in, step 2: exchange the 6-digit code for a session. */
export const otpVerifySchema = z
  .object({
    ...otpDestinationShape,
    code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  })
  .refine(hasOneDestination, { message: 'Enter a phone number or an email address' });
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

/** Set a new password from a reset link. */
export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  password: passwordField,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Lender-captured borrower record. `monthlyIncome` is submitted in major
 * Namibian Dollar units and converted to cents server-side.
 */
export const createBorrowerSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Surname is required'),
  idNumber: z
    .string()
    .min(6, 'A valid ID or passport number is required')
    .refine(isPlausibleId, 'Enter a valid Namibian ID or passport number'),
  phone: z
    .string()
    .min(6, 'A contact number is required')
    .refine(isPlausiblePhone, 'Enter a valid phone number'),
  email: z.string().email('A valid email is required'),
  address: addressSchema,
  employer: z.string().min(1, 'Employer is required'),
  occupation: z.string().min(1, 'Occupation is required'),
  monthlyIncome: z.coerce.number().int().min(1, 'Monthly income is required'),
  employmentType: z.nativeEnum(EmploymentType),
  // Collexia debt-order client reference (unique per tenant); usually captured
  // after the client is first loaded, so optional at creation.
  collexiaClientNo: z.string().max(50).optional(),
  bankAccount: bankAccountSchema,
});
export type CreateBorrowerInput = z.infer<typeof createBorrowerSchema>;

// Correct a borrower's details. Bank account / address are edited via their own
// endpoints; omit them here. Adds the audit-only fields the import sets.
export const updateBorrowerSchema = createBorrowerSchema
  .omit({ address: true, bankAccount: true })
  .extend({
    // Email is optional when correcting imported records (many have none).
    email: z.string().email('A valid email is required').optional().or(z.literal('')),
    gender: z.string().max(40).optional().or(z.literal('')),
    payDay: z.string().max(40).optional().or(z.literal('')),
    status: z.string().max(40).optional().or(z.literal('')),
    since: z.string().optional().or(z.literal('')),
    // Empty string clears the Collexia reference.
    collexiaClientNo: z.string().max(50).optional().or(z.literal('')),
  })
  .partial();
export type UpdateBorrowerInput = z.infer<typeof updateBorrowerSchema>;

/** Add the English ordinal suffix to a day number (1 → "1st", 22 → "22nd"). */
const ordinalDay = (n: number): string => {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;

  return `${n}${suffix[(v - 20) % 10] ?? suffix[v] ?? suffix[0]}`;
};

// "End of month" plus every calendar day (1st–31st).
export const PAY_DAY_OPTIONS: readonly string[] = [
  'End of month',
  ...Array.from({ length: 31 }, (_, i) => ordinalDay(i + 1)),
];

/** Absorb a duplicate borrower into the current one (survivor = the URL :id). */
export const mergeBorrowerSchema = z.object({
  duplicateId: z.string().min(1, 'Select a borrower to merge'),
});
export type MergeBorrowerInput = z.infer<typeof mergeBorrowerSchema>;

/** Add or replace a borrower address / bank account from the dashboard. */
export const createBorrowerAddressSchema = addressSchema;
export type CreateBorrowerAddressInput = z.infer<typeof createBorrowerAddressSchema>;
export const createBorrowerBankAccountSchema = bankAccountSchema;
export type CreateBorrowerBankAccountInput = z.infer<typeof createBorrowerBankAccountSchema>;

/** Edit an existing address / bank account in place (audit correction). */
export const updateAddressSchema = addressSchema.partial();
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
export const updateBankAccountSchema = bankAccountSchema.partial();
export type UpdateBankAccountInput = z.infer<typeof updateBankAccountSchema>;

/**
 * Lender-wide fee settings. Levy and insurance are fractions of the loan amount
 * (e.g. 0.0103 = 1.03%); `stampDuty` and `insuranceFlat` are major N$ amounts
 * converted to cents server-side. These feed every loan's fee calculation.
 */
export const feeSettingsSchema = z.object({
  namfisaLevyRate: z.coerce.number().min(0).max(1),
  stampDuty: z.coerce.number().min(0),
  insuranceRate: z.coerce.number().min(0).max(1),
  insuranceFlat: z.coerce.number().min(0),
  monthlyRate: z.coerce.number().min(0).max(0.05).optional(),
  // Bank of Namibia yearly rate that term loans are priced from (fraction).
  bonRate: z.coerce.number().min(0).max(MAX_ANNUAL_RATE).optional(),
  // Longest term a term loan may run, in months.
  maxLongTermMonths: z.coerce.number().int().min(1).max(MAX_AMORTISED_TERM_MONTHS).optional(),
  // Days after a due date before an unpaid monthly-renewal loan renews.
  renewalGraceDays: z.coerce.number().int().min(0).max(MAX_RENEWAL_GRACE_DAYS).optional(),
});
export type FeeSettingsInput = z.infer<typeof feeSettingsSchema>;

/**
 * A named interest-rate plan ("product"). `interestRate` is a fraction capped at
 * the NAMFISA ceiling; promotional rates (e.g. 0.25, or 0 for an interest-free
 * loan) are expressed here. Products can be deactivated rather than deleted.
 */
export const loanProductSchema = z.object({
  name: z.string().min(1, 'A product name is required').max(80),
  loanType: z.nativeEnum(LoanType).optional(),
  interestRate: z.coerce.number().min(0).max(MAX_FINANCE_CHARGE_RATE),
  // The calculation method loans on this plan start with (default payday).
  method: z.nativeEnum(InterestMethod).optional(),
  // Term loans: margin added to the BoN rate (fraction per year).
  marginRate: z.coerce.number().min(0).max(MAX_ANNUAL_RATE).optional(),
  // Monthly renewal: what each renewal charges the rate on.
  renewalBasis: z.nativeEnum(RenewalBasis).optional(),
  active: z.coerce.boolean().optional(),
  isDefault: z.coerce.boolean().optional(),
});
export type LoanProductInput = z.infer<typeof loanProductSchema>;

/** Edit an existing product (incl. toggling `active`). All fields optional. */
export const updateLoanProductSchema = loanProductSchema.partial();
export type UpdateLoanProductInput = z.infer<typeof updateLoanProductSchema>;

/**
 * The lender's legal identity as it appears on the header of generated loan
 * agreements (NAMFISA requires the microlender's licence details and contact
 * information on the agreement). All fields optional so a tenant can fill them
 * in incrementally; the agreement falls back to the tenant name where blank.
 */
export const lenderIdentitySchema = z.object({
  // The business's display name and town live on the Tenant record; the rest are
  // TenantSettings. Editing them here keeps all agreement-header details in one
  // place. `name`/`town` are trimmed but not required (fall back to existing).
  name: z.string().max(120).optional().or(z.literal('')),
  town: z.string().max(120).optional().or(z.literal('')),
  // The NAMFISA principal officer who signs agreements and statements for the
  // lender; their signature and initials are captured separately.
  principalOfficerName: z.string().max(120).optional().or(z.literal('')),
  // Printed on the letterhead and inside the drawn company stamp.
  website: z.string().max(160).optional().or(z.literal('')),
  legalName: z.string().max(160).optional().or(z.literal('')),
  namfisaLicenceNo: z.string().max(80).optional().or(z.literal('')),
  registrationNo: z.string().max(80).optional().or(z.literal('')),
  physicalAddress: z.string().max(240).optional().or(z.literal('')),
  postalAddress: z.string().max(240).optional().or(z.literal('')),
  contactPhone: z
    .string()
    .max(40)
    .optional()
    .or(z.literal(''))
    .refine((v) => !v || isPlausiblePhone(v), 'Enter a valid phone number'),
  contactEmail: z
    .string()
    .max(160)
    .optional()
    .or(z.literal(''))
    .refine((v) => !v || z.string().email().safeParse(v).success, 'Enter a valid email'),
});
export type LenderIdentityInput = z.infer<typeof lenderIdentitySchema>;

/**
 * Inputs for a loan quote preview. `amount` is in major N$ units. An optional
 * `productId` selects a rate plan; `interestRate` (fraction) overrides it for a
 * one-off promotional rate. `bankCharges` is a flat major-N$ add-on.
 */
export const loanQuoteSchema = z.object({
  loanType: z.nativeEnum(LoanType),
  amount: z.coerce.number().int().min(500, 'Minimum amount is N$ 500').max(500000),
  // The per-method term limit (payday 5, monthly renewal 1, term loan up to the
  // lender's maximum) is enforced by the domain pricing functions.
  termMonths: z.coerce.number().int().min(1).max(MAX_AMORTISED_TERM_MONTHS),
  productId: z.string().optional().or(z.literal('')),
  interestRate: z.coerce.number().min(0).max(MAX_FINANCE_CHARGE_RATE).optional(),
  bankCharges: z.coerce.number().min(0).optional(),
  // Calculation method; omitted = the rate plan's method, else payday.
  method: z.nativeEnum(InterestMethod).optional(),
  renewalBasis: z.nativeEnum(RenewalBasis).optional(),
  // Term loans: margin over the BoN rate (fraction per year).
  marginRate: z.coerce.number().min(0).max(MAX_ANNUAL_RATE).optional(),
});
export type LoanQuoteInput = z.infer<typeof loanQuoteSchema>;

/** Disburse a new loan to an existing borrower. */
export const createLoanSchema = loanQuoteSchema.extend({
  borrowerId: z.string().min(1, 'A borrower is required'),
  collateral: z.string().max(200).optional().or(z.literal('')),
  // NAMFISA purpose category (Part 7.3 of the quarterly return).
  purpose: z.nativeEnum(LoanPurpose).optional(),
});
export type CreateLoanInput = z.infer<typeof createLoanSchema>;

/** Record a repayment against the next due instalment. */
export const recordRepaymentSchema = z.object({
  paidAt: z.string().datetime().optional(),
});
export type RecordRepaymentInput = z.infer<typeof recordRepaymentSchema>;

/**
 * Record an actual payment against a loan. `amount` is submitted in major
 * Namibian Dollar units and converted to cents server-side.
 */
export const createPaymentSchema = z.object({
  loanId: z.string().min(1, 'A loan is required'),
  amount: z.coerce.number().min(1, 'A payment amount is required'),
  method: z.nativeEnum(PaymentMethod).default(PaymentMethod.Cash),
  paidAt: z.string().min(4, 'A payment date is required'),
  badDebt: z.coerce.boolean().optional(),
  note: z.string().max(280).optional().or(z.literal('')),
});
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

/**
 * Record an operating expense or owner drawing for the lender. `amount` is
 * submitted in major Namibian Dollar units and converted to cents server-side.
 */
export const createExpenseSchema = z.object({
  kind: z.nativeEnum(ExpenseKind).default(ExpenseKind.Expense),
  category: z.string().min(1, 'A category is required'),
  amount: z.coerce.number().min(0.01, 'An amount is required'),
  period: z.string().max(40).optional().or(z.literal('')),
  incurredAt: z.string().optional().or(z.literal('')),
  note: z.string().max(280).optional().or(z.literal('')),
});
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

/**
 * Record capital injected into the cash-loan book (an "Additional Investment").
 * `amount` is submitted in major Namibian Dollar units and converted to cents
 * server-side.
 */
export const createInvestmentSchema = z.object({
  name: z.string().min(1, 'A name is required'),
  amount: z.coerce.number().min(0.01, 'An amount is required'),
  period: z.string().max(40).optional().or(z.literal('')),
  contributedAt: z.string().optional().or(z.literal('')),
  note: z.string().max(280).optional().or(z.literal('')),
});
export type CreateInvestmentInput = z.infer<typeof createInvestmentSchema>;

/**
 * Record operational income that is not a loan repayment or owner capital (e.g.
 * recoveries, admin fees). `amount` is submitted in major Namibian Dollar units
 * and converted to cents server-side.
 */
export const createIncomeSchema = z.object({
  category: z.string().min(1, 'A category is required'),
  amount: z.coerce.number().min(0.01, 'An amount is required'),
  period: z.string().max(40).optional().or(z.literal('')),
  incurredAt: z.string().optional().or(z.literal('')),
  note: z.string().max(280).optional().or(z.literal('')),
});
export type CreateIncomeInput = z.infer<typeof createIncomeSchema>;

/** Set the lender's opening/bank balance (major N$), used by available balance. */
export const openingBalanceSchema = z.object({
  openingBalance: z.coerce.number(),
});
export type OpeningBalanceInput = z.infer<typeof openingBalanceSchema>;

/** The bank balance the lender saw on a given day (N$ major), for the Finance reconciliation. */
export const bankBalanceSchema = z.object({
  bankBalance: z.coerce.number(),
  bankBalanceAt: z.string().min(4, 'A date is required'),
});
export type BankBalanceInput = z.infer<typeof bankBalanceSchema>;

/**
 * Move a loan application along its lifecycle: into Review (triage), Approved
 * (disburses the loan) or Declined. `reason` is captured on a decline and shown
 * in the application's activity timeline.
 */
export const updateApplicationStatusSchema = z.object({
  status: z.union([
    z.literal(ApplicationStatus.Review),
    z.literal(ApplicationStatus.Approved),
    z.literal(ApplicationStatus.Declined),
  ]),
  reason: z.string().max(500).optional().or(z.literal('')),
});
export type UpdateApplicationStatusInput = z.infer<typeof updateApplicationStatusSchema>;

/**
 * Settle a loan early by clearing the full outstanding balance in one payment.
 * The amount is the server-held balance (cents), so it is never sent by the
 * client — only how and when the payoff was made.
 */
export const settleLoanSchema = z.object({
  method: z.nativeEnum(PaymentMethod).default(PaymentMethod.Cash),
  paidAt: z.string().min(4, 'A payment date is required'),
  note: z.string().max(280).optional().or(z.literal('')),
});
export type SettleLoanInput = z.infer<typeof settleLoanSchema>;

/** Write off an unrecoverable loan as bad debt; the reason is required. */
export const writeOffLoanSchema = z.object({
  reason: z.string().min(3, 'A reason is required').max(500),
});
export type WriteOffLoanInput = z.infer<typeof writeOffLoanSchema>;

/**
 * Settle a loan by waiving whatever is still owed (a small remainder after a
 * rounding or loading error, typically). The loan reads settled; the waived
 * amount is reported as bad debt. The reason is required.
 */
export const waiveLoanSchema = z.object({
  reason: z.string().min(3, 'A reason is required').max(500),
});
export type WaiveLoanInput = z.infer<typeof waiveLoanSchema>;

/**
 * Correct imported loan data. All optional. "Safe" fields apply any time; the
 * financial core (`amount` = principal in major N$, `termMonths`, `interestRate`)
 * is only accepted by the server while the loan has no payments, in which case it
 * re-prices. `status` is limited to the non-terminal book states (closure goes
 * through settle / write-off / cancel). Money fees are major N$.
 */
export const updateLoanSchema = z.object({
  disbursedAt: z.string().optional().or(z.literal('')),
  nextDueAt: z.string().optional().or(z.literal('')),
  status: z
    .union([
      z.literal(LoanStatus.Active),
      z.literal(LoanStatus.Arrears),
      z.literal(LoanStatus.PartlyPaid),
    ])
    .optional(),
  collateral: z.string().max(200).optional().or(z.literal('')),
  originMonth: z.string().max(40).optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
  bankCharges: z.coerce.number().min(0).optional(),
  namfisaLevy: z.coerce.number().min(0).optional(),
  stampDuty: z.coerce.number().min(0).optional(),
  insurance: z.coerce.number().min(0).optional(),
  amount: z.coerce.number().int().min(500).max(500000).optional(),
  termMonths: z.coerce.number().int().min(1).max(MAX_AMORTISED_TERM_MONTHS).optional(),
  interestRate: z.coerce.number().min(0).max(MAX_FINANCE_CHARGE_RATE).optional(),
});
export type UpdateLoanInput = z.infer<typeof updateLoanSchema>;

/**
 * Change how a loan is calculated. The loan is re-derived from its origination
 * inputs (principal, fees, disbursement date, payments) under the new method.
 * `interestRate` is the monthly origination / renewal rate (payday and monthly
 * renewal); `termMonths` and `marginRate` apply to term loans (and `termMonths`
 * to payday). Omitted values keep what the loan already has.
 */
export const changeLoanMethodSchema = z.object({
  method: z.nativeEnum(InterestMethod),
  renewalBasis: z.nativeEnum(RenewalBasis).optional(),
  interestRate: z.coerce.number().min(0).max(MAX_FINANCE_CHARGE_RATE).optional(),
  termMonths: z.coerce.number().int().min(1).max(MAX_AMORTISED_TERM_MONTHS).optional(),
  marginRate: z.coerce.number().min(0).max(MAX_ANNUAL_RATE).optional(),
});
export type ChangeLoanMethodInput = z.infer<typeof changeLoanMethodSchema>;

/** Cancel a payment-free loan (created in error / fell through); reason required. */
export const cancelLoanSchema = z.object({
  reason: z.string().min(3, 'A reason is required').max(500),
});
export type CancelLoanInput = z.infer<typeof cancelLoanSchema>;

/** Mark whether the loan's funds have physically left the lender's account. */
export const markDisbursementSchema = z.object({
  released: z.boolean(),
});
export type MarkDisbursementInput = z.infer<typeof markDisbursementSchema>;

/** Set the loan's Collexia debt-order loading state. */
export const markCollexiaSchema = z.object({
  status: z.nativeEnum(CollexiaStatus),
});
export type MarkCollexiaInput = z.infer<typeof markCollexiaSchema>;

/** White-label branding returned by GET /api/tenants/me; bridges the Prisma row to the domain shape. */
export const tenantBrandingSchema = z.object({
  slug: z.string(),
  name: z.string(),
  short: z.string(),
  accent: z.string(),
  plan: z.nativeEnum(PlanId),
});

// ── Regulatory reporting ─────────────────────────────────────────────────────

/**
 * The NAMFISA quarterly figures the loan register cannot derive (complaints,
 * branches, provision movement, ledger liabilities). Keys are validated against
 * {@link NAMFISA_MANUAL_FIELDS} so the form and the stored blob cannot drift.
 * Money fields are submitted in major Namibian Dollar units and converted to
 * cents server-side, like every other monetary payload.
 */
export const regulatoryFiguresSchema = z
  .record(z.string(), z.coerce.number().min(0))
  .refine((figures) => Object.keys(figures).every(isManualFieldKey), {
    message: 'Unknown NAMFISA figure',
  });
export type RegulatoryFiguresInput = z.infer<typeof regulatoryFiguresSchema>;

/** Save (upsert) one quarter's manually-captured figures. */
export const saveRegulatoryReturnSchema = z.object({
  figures: regulatoryFiguresSchema,
  notes: z.string().max(2000).optional().or(z.literal('')),
});
export type SaveRegulatoryReturnInput = z.infer<typeof saveRegulatoryReturnSchema>;

/** A `YYYY-Qn` reporting quarter, e.g. "2026-Q2". */
export const quarterKeySchema = z
  .string()
  .regex(/^\d{4}-Q[1-4]$/, 'Expected a quarter like 2026-Q2');

/** A `YYYY-MM` reporting month, e.g. "2026-02". */
export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected a month like 2026-02');

/** Re-label an application's supporting document (e.g. a payslip uploaded as a statement). */
export const updateDocumentKindSchema = z.object({
  kind: z
    .nativeEnum(DocumentKind)
    .refine(isSupportingDocumentKind, 'Choose ID, payslip, bank statement or proof of residence'),
});
export type UpdateDocumentKindInput = z.infer<typeof updateDocumentKindSchema>;

/** Attach documents already on the borrower's profile to their application. */
export const attachProfileDocumentsSchema = z.object({
  documentIds: z.array(z.string().min(1)).min(1, 'Choose at least one document').max(20),
});
export type AttachProfileDocumentsInput = z.infer<typeof attachProfileDocumentsSchema>;

// ── Client portal ────────────────────────────────────────────────────────────

/**
 * The details a new client gives when their account is created, before they
 * apply. Used to prefill the application and to find an account that already
 * exists for the same person (ID number or phone).
 */
export const clientProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name').max(80),
  lastName: z.string().trim().min(1, 'Enter your surname').max(80),
  idNumber: z
    .string()
    .trim()
    .min(1, 'Enter your ID or passport number')
    .refine(isPlausibleId, 'Enter a valid Namibian ID or passport number'),
  dateOfBirth: z.string().refine(isAdult, 'You must be at least 18, and the date must be real'),
  phone: z
    .string()
    .trim()
    .min(6, 'Enter your phone number')
    .refine(isPlausiblePhone, 'Enter a valid phone number'),
});
export type ClientProfileInput = z.infer<typeof clientProfileSchema>;

/** Prove you own an existing account by a code sent to the contact on file. */
export const claimRequestSchema = z.object({
  idNumber: z.string().trim().min(1),
  phone: z.string().trim().min(1),
  channel: z.enum(['email', 'phone']),
});
export type ClaimRequestInput = z.infer<typeof claimRequestSchema>;

export const claimVerifySchema = claimRequestSchema.extend({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});
export type ClaimVerifyInput = z.infer<typeof claimVerifySchema>;

/** Switch the session to another account the signed-in person owns. */
export const switchAccountSchema = z
  .object({ userId: z.string().min(1).optional(), tenantSlug: z.string().min(1).optional() })
  .refine((value) => Boolean(value.userId) !== Boolean(value.tenantSlug), {
    message: 'Choose one account',
  });
export type SwitchAccountInput = z.infer<typeof switchAccountSchema>;

/** Keys never kept in a draft: signatures, consents and the terms version are given afresh. */
export const DRAFT_EXCLUDED_KEYS = [
  'signature',
  'initials',
  'consent',
  'tcAccepted',
  'tcVersion',
] as const;

/** Largest draft accepted, as JSON characters: a form's worth of text, never files. */
export const MAX_DRAFT_SIZE = 50_000;

/**
 * An unfinished application, saved as the client types. Deliberately loose: a
 * draft is incomplete by definition, and the full `createApplicationSchema`
 * applies when it is submitted.
 */
export const applicationDraftSchema = z.object({
  data: z
    .record(z.unknown())
    .refine((data) => JSON.stringify(data).length <= MAX_DRAFT_SIZE, 'This draft is too large'),
  step: z.number().int().min(0).max(4),
});
export type ApplicationDraftInput = z.infer<typeof applicationDraftSchema>;

/**
 * The application schema with every field optional and forgiving: a field that
 * does not validate (half-typed, or from an older form) is dropped on its own
 * instead of failing the whole draft. Objects and lists are made lenient
 * field by field.
 */
const lenient = (schema: z.ZodTypeAny): z.ZodTypeAny => {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return lenient(schema.unwrap());
  }

  if (schema instanceof z.ZodObject) {
    const shape: Record<string, z.ZodTypeAny> = schema.shape;

    return z
      .object(
        Object.fromEntries(Object.entries(shape).map(([key, value]) => [key, lenient(value)])),
      )
      .optional()
      .catch(undefined);
  }

  if (schema instanceof z.ZodArray) {
    return z.array(lenient(schema.element)).optional().catch(undefined);
  }

  return schema.optional().catch(undefined);
};

const applicationDraftValuesSchema = lenient(createApplicationSchema.innerType());

/** The usable part of a saved draft, ready to prefill the application form. */
export const parseApplicationDraft = (data: unknown): Partial<CreateApplicationInput> => {
  const parsed: Partial<CreateApplicationInput> | undefined =
    applicationDraftValuesSchema.parse(data);

  return parsed ?? {};
};
