# 0008. Clients sign in without passwords and are identified per lender

**Status:** Accepted (November 2026), amended by
[0012](0012-one-sign-in-and-client-self-registration.md): codes now also go to people the
lender does not know yet, who get a new client account. Extends the SMS-code sign-in built
for the mobile app in September 2026.

## Context

Clients need to see their loans without a lender's staff creating accounts or resetting
passwords for them. A client is someone the lender already knows: their phone and email are
on a borrower record or an application. The same person can be a client of two lenders, or
staff at one and a client of another. `User.email` is unique across the platform because
staff sign in with it.

## Decision

Clients never have a password. They prove they hold a phone number or email address the
lender has on file:

- **One-time code** by SMS (`phone`) or email (`email`): `POST /api/auth/otp/request` then
  `/verify`, with the lender named by `x-tenant`. Codes are six digits, hashed with a pepper,
  valid five minutes, single use, five attempts, at most one per minute and five per hour per
  destination, plus a per-IP throttle.
- **Google**: the verified Google email is treated the same way as an emailed code
  (see [0009](0009-google-sign-in.md)).

A request always answers 204, whether or not the destination is known, so the endpoint
cannot be used to find out who is a customer. A code is only ever sent to a destination found
on a `Borrower` or `LoanApplication` of that tenant.

The login is a `User` with role `borrower`, scoped to one tenant:

- phone logins are keyed by `(tenantId, phone)`;
- email logins are keyed by an `AuthAccount` row with provider `email` and account id
  `<tenantId>:<email>`. `User.email` stays null for them, so the platform-wide uniqueness of
  staff emails is never in play.

On sign-in the login is linked to the borrower record with that phone or email if it is not
already linked; approving an application links an existing unlinked login too. A staff
account can never be signed in through a client code.

## Consequences

- No client passwords to store, leak or reset, and no account-creation step for staff.
- A client's access is exactly as good as the contact details on file. A wrong email on a
  borrower record gives the portal to whoever holds that mailbox, so staff edits to phone and
  email are security-relevant.
- Email codes work in production today (Resend). SMS codes need an SMS vendor: until one is
  configured the API only writes codes to its log, and the sign-in page hides the SMS option
  in production.
- `PhoneOtp` now holds codes for either channel (`phone` or `email` set, never both); the
  table keeps its original name.
- Two borrower records sharing an email resolve to the one with the most recent loan.
