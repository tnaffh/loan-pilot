/**
 * Borrower logins that are not keyed by phone are keyed by a verified email
 * address within one lender, stored as an `AuthAccount` row. `User.email` is
 * unique across the whole platform (staff sign in with it), so it cannot carry
 * a borrower's address: the same person may be a client of two lenders, or a
 * staff member of one and a client of another.
 */
export const BORROWER_EMAIL_PROVIDER = 'email';

export const borrowerEmailAccountId = (tenantId: string, email: string): string =>
  `${tenantId}:${email.trim().toLowerCase()}`;

/** The email address inside an account id built by {@link borrowerEmailAccountId}. */
export const emailOfBorrowerAccount = (providerAccountId: string): string =>
  providerAccountId.slice(providerAccountId.indexOf(':') + 1);
