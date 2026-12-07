# 0012. One sign-in for everyone; clients register themselves; applying needs an account

**Status:** Accepted (December 2026). Amends [0007](0007-one-portal-host.md) and
[0008](0008-passwordless-borrower-identity.md); changes the client part of
[0009](0009-google-sign-in.md).

## Context

The first version of the sign-in page asked people to choose "I'm a client" or "I work
here", and a client could only sign in if the lender already had their email or phone on a
borrower record or application. A new customer who arrived from a lender's website and
tried to sign in was told there was no account for them, while the website's apply form
took applications from anyone with no account at all. Staff who were also borrowers had no
way to see their own loans. Lenders want one place where a customer signs up, applies and
follows their loan.

## Decision

**One flow, no role choice.** The sign-in card asks for an email (or, on a lender's page,
optionally a phone) and sends a one-time code; Google and a staff password are
alternatives. Who the person is follows from what they proved, in `IdentityService`:

1. An account keyed by that email (staff, platform operator, or a legacy client with a
   password) signs in — when the page names no lender, or names that account's lender.
2. Otherwise, on a lender's page, the person is that lender's client: their existing client
   login, or one linked to a borrower record carrying that email, or **a new client login**.
3. Otherwise (the plain page, unknown email) there is nothing to sign in to.

Staff of one lender on another lender's page are that lender's clients, by rule 2.

**Codes go to anyone on a lender's page.** Because a verified address now creates an
account, a code is sent to any email (or phone) requested from a lender's page. On the plain
page a code goes only to an address that has an account. Requests still always answer 204,
so neither page reveals who is a customer. The per-destination and per-IP limits are the
protection against using the form to mail or text strangers.

**New clients give their details before applying.** The portal's first screen asks for
name, ID or passport number, date of birth and phone, stored as a `ClientProfile`. These
prefill the application.

**A second account for the same person is caught, and joined only with proof.** The ID
number and phone are checked against the lender's borrowers, applications and other
clients' profiles. A borrower record that already carries this login's email or phone is
simply linked. Anything else is a 409 `account_exists` showing the existing account's
contacts masked (`h•••@e•••.na`, `••• ••• 4567`). The person can ask for a code sent **to
that contact on file** — never to an address typed on the form — and entering it joins the
logins: if another login owns the account, the new email moves onto it and the session
switches to it; otherwise the contact and borrower record are added to the new login. If no
contact can be reached (no email on file, no SMS vendor), they are told to contact the
lender.

**Applying needs an account.** `POST /api/applications` requires a client session; the
lender comes from the session, never a header, and the application records the login that
made it (`LoanApplication.userId`). Document uploads to an application require the same
login. The application form lives in the portal (`/apply`); a lender site's `/apply`
redirects to that lender's sign-in with `next=/apply`, keeping any amount, term and type the
calculator passed. The mobile app sends signed-out users to sign in before applying.

**Unfinished applications are kept.** The portal form saves the client's answers as they
type (a moment after they stop, and on every step change) as an `ApplicationDraft`, one per
login, on the server so it follows them to another device. The portal home offers "Finish
your application", which reopens the form on the step they left. Signatures, consents, the
terms version and files are never kept: they are given afresh when the client submits, and
the form says so when it resumes. Submitting deletes the draft. A draft is read back
leniently (`parseApplicationDraft`): a field that no longer validates is dropped on its
own instead of discarding the draft.

**Clients follow their applications in the portal.** Every application the client made is
listed with its status (received, being reviewed, approved or not approved), the dates, a
reference and the lender's reason when one is given.

**One person, several accounts, one switcher.** Accounts are tied together by the emails a
login has proved (its own address and its client email sign-ins). `GET /api/auth/accounts`
lists the person's workspaces — staff or platform, client logins, and lenders where a
borrower record or application carries their email but no login exists yet — and
`POST /api/auth/switch` issues a session for one of them, creating the client login if
needed. The staff user menu and the portal's account menu show "Switch to".

## Consequences

- A customer can arrive at any lender's website, sign up and apply in one sitting, and
  follow the application in the same place. Lenders see who applied as a signed-in client.
- The sign-in page no longer needs explaining. Staff can sign in by emailed code as well as
  password; that is no weaker than before, since password reset already worked by email.
- Anyone can create a client login with a lender by proving an email. Those logins hold
  nothing until the person applies: they are not borrowers and staff do not see them as
  records. Abandoned sign-ups accumulate as empty `User` rows; they are harmless and could
  be pruned.
- Joining accounts relies on the contacts the lender recorded, the same trust ADR 0008
  already places in them. A wrong email on a borrower record lets whoever holds that mailbox
  confirm the account.
- Two unrelated people sharing a phone number (families do) will see "account exists" when
  the second signs up; they can correct the number, or the lender can help. The ID number is
  the stronger signal and is unique per lender among profiles.
- Old public links straight to an apply page still work, through sign-in. Anonymous
  applications from older mobile builds are refused; the mobile app is not yet in the stores.
- SMS codes to unknown numbers become possible once an SMS vendor is wired: watch for SMS
  pumping and keep the limits tight.
