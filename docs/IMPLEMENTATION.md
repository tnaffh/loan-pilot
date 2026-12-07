# LoanPilot — Implementation status

_Last updated: 30 November 2026._

What is built, where it lives and what is still open. For why things are shaped the way they
are, see [`adr/`](adr/README.md); for the product and regulatory background,
[`CONTEXT.md`](CONTEXT.md); for hosts, containers and configuration,
[`INFRASTRUCTURE.md`](INFRASTRUCTURE.md); for the data model, [`DATABASE.md`](DATABASE.md).

## The shape

```
packages/domain      framework-free rules, enums, money maths, Zod schemas (only dep: zod)
apps/api             NestJS 11 + Prisma 6 + Passport JWT, prefix /api, port 4000
apps/web             Next.js 16: every lender's public site + the platform page, port 3000
apps/dashboard       Next.js 16: staff console, platform console, client portal, port 3001
apps/mobile          Expo SDK 57 borrower app (Raccoons Finance)
deploy/              production compose stack, nginx snippets, backup script, runbook
docs/                this file, CONTEXT, INFRASTRUCTURE, DATABASE, adr/
```

Apps depend on the domain; the domain depends on nothing internal.

## `packages/domain`

| Module | Holds |
| --- | --- |
| `enums.ts` | String enums mirroring the Prisma enums |
| `money.ts` | `toCents`, `fromCents`, `formatNad`, `splitInstalments` |
| `loan-math.ts`, `interest-methods.ts`, `pricing.ts` | `quote()` with NAMFISA caps, the three calculation methods (payday, monthly renewal, term loan), fee gross-up, `quoteWithPricing` for the public calculators |
| `affordability.ts` | `assessAffordability()`: borrower keeps at least 50% of take-home pay |
| `schemas.ts` | Every request schema, shared by forms and the API |
| `application-steps.ts` | The five application steps and document slots, shared by web and mobile |
| `identity.ts` | Namibian ID parsing, phone keys, age checks |
| `permissions.ts`, `auth.ts` | Permission catalogue, system roles, `SessionUser`, `can()` |
| `site.ts` | Tenant sites: host classification, slugs and reserved labels, landing-page templates and who may use them, site content, tenant enrolment schemas |
| `reports.ts` | NAMFISA quarterly return and monthly report derivations |
| `ai-review.ts` | AI document review report shape and the rules that cap its recommendation |
| `terms.ts`, `collateral-terms.ts`, `activity.ts`, `dates.ts` | Agreement terms, activity timeline, date helpers |

## `apps/api`

| Module | What it does |
| --- | --- |
| `auth` | One sign-in flow for everyone ([ADR 0012](adr/0012-one-sign-in-and-client-self-registration.md)): emailed or texted one-time code, Google, or a staff password; `IdentityService` decides from the verified email whether the person is staff, an existing client or a new client; account listing and switching for people with several accounts; staff invitations, password reset; live per-request session |
| `portal` | The signed-in client's details (`GET /portal/me`, `PUT /portal/profile`), their unfinished application (`GET/PUT/DELETE /portal/draft`), duplicate-account detection, and joining a new login to an existing account with a code sent to the contact on file (`/portal/claim/*`) |
| `sites` | `GET /public/site?host=` (which lender a host belongs to), `GET /public/sites/:slug` (+ `/logo`), `GET /public/sign-in-methods`; `GET/PATCH /settings/site` (a lender's template and wording); dynamic CORS for tenant hosts |
| `platform` | Platform operators only: list lenders with their book, **enrol a lender**, edit plan/status/custom domain, re-send the administrator's invitation |
| `tenants` | Tenant resolution for public requests (`x-tenant`), branding for the signed-in user |
| `applications`, `documents` | Client applications (a client session is required) and staff-captured ones, document upload by the applying client, approval (creates the borrower and the loan), a client's own applications |
| `borrowers` | Borrower records, addresses, bank accounts, merge, statement letters |
| `loans`, `payments` | Quote, disburse, repayments, settle, waive, write off, cancel, change calculation method, monthly renewals (daily cron), statements |
| `agreements` | Loan and collateral agreement PDFs with signatures, initials and stamp; emailed copies |
| `expenses`, `income`, `investments` | The lender's own books: costs, drawings, other income, capital |
| `stats` | Overview figures per role; `series` (monthly cash flow, status mix); `portfolio` (arrears ageing, instalments due per week) |
| `reports` | NAMFISA quarterly return and monthly report |
| `settings` | Fees and levies, rate plans, lender identity, logo, signing and stamp |
| `ai` | Click-to-run AI document review; per-lender provider keys, encrypted |
| `users`, `roles`, `audit`, `mail`, `sms`, `health` | Staff management, custom roles, change log, Resend email, SMS (log transport only), health check |

## `apps/web`

One deployment serves every lender, chosen by the request host
([ADR 0005](adr/0005-tenant-sites-by-host.md)).

- `next.config.ts` rewrites every request to `src/app/sites/[host]/…`; server components ask
  the API which lender the host belongs to (60-second cache) and render that lender's
  template. Metadata, icons, Open Graph image, `robots.txt`, `sitemap.xml` and the web
  manifest are all per lender.
- **Templates** ([ADR 0006](adr/0006-landing-page-templates.md)): `trust`, `fintech` and
  `bold` (`src/components/templates/`) are open to every lender; `rfs`
  (`src/components/rfs/`) is the bespoke multi-page Raccoons site and is exclusive to
  Raccoons. All show a live loan calculator priced against the lender's own rates.
- **Platform page** (`src/components/platform/landing.tsx`) on the platform root domain.
- **`/apply`** redirects to the lender's sign-in with `next=/apply` (keeping the calculator's
  amount, term and type): applying needs an account, and the form lives in the client portal.
- A suspended lender's host shows a plain "unavailable" page; an unknown host is a 404.

## `apps/dashboard`

One app, three experiences, chosen by role.

- **Sign-in** (`/login`): one centred card for everyone, lender-branded with `?tenant=<slug>`
  ([ADR 0007](adr/0007-one-portal-host.md), [ADR 0012](adr/0012-one-sign-in-and-client-self-registration.md)).
  Email then a one-time code, or Google, or a staff password; the API works out whether the
  person is staff, a client or new. `?next=` (same-site paths only) says where to land.
  Invitation, forgot and reset pages share the same card.
- **Lender console**: Overview (four headline figures, cash flow, cash position, arrears
  ageing, instalments coming in, loans by status, worklists, a getting-started checklist for
  a new lender — [ADR 0011](adr/0011-dashboard-charts.md)), Loans and loan detail,
  Applications (board and table, review sheet, AI review), Borrowers and borrower detail,
  Calendar, Finance, Reports, Users, Roles, Settings (Business details, Website, Levies &
  fees, Rate plans, Signing & stamp, AI review). Capabilities are gated by granular
  permissions.
- **Platform console** (platform operators): Overview across lenders, **Lenders** (enrol,
  edit, suspend, custom domain, re-send invitation), Operators.
- **Client portal** (role `borrower`): a new client first gives their details (with the
  "you already have an account" confirmation when they match an existing one); then one page
  with their loans, what is owed and when, repayment schedule, statement of account,
  every application they made with its status, a "finish your application" card for a saved
  draft, an "apply for a loan" prompt and the lender's contact details; and `/apply`, the
  five-step application form, prefilled from their details and saved as they type. A person who is
  also staff somewhere switches between workspaces from the account menu.

## `apps/mobile`

Expo borrower app for Raccoons: calculator, five-step application with camera documents and
signature (signed-in only), SMS-code sign-in that also creates new accounts, loans,
statement, profile. See `apps/mobile/AGENTS.md`. It names
no tenant and so uses `DEFAULT_TENANT_SLUG`; SMS sign-in needs an SMS vendor (below).

## Running it

```bash
pnpm install
pnpm db:up
pnpm --filter @loan-pilot/api prisma:migrate
pnpm --filter @loan-pilot/api db:seed
pnpm dev
pnpm typecheck && pnpm lint && pnpm test && pnpm format:check
```

Local addresses and seed sign-ins are in [`INFRASTRUCTURE.md`](INFRASTRUCTURE.md#local-development)
and [`DATABASE.md`](DATABASE.md#seed-data-development).

## Open work

**Platform**

- A dedicated platform domain (optional; the platform runs on Raccoons' domain until then).
- A real contact address for the platform page (`PLATFORM_CONTACT_EMAIL`).

**Known gaps**

- **SMS vendor**: only a log transport exists, so texted sign-in codes are not delivered.
  Clients use emailed codes or Google on the web; the mobile app's sign-in depends on this.
- **Billing**: plans are labels; nothing is charged and `Invoice` is unused.
- **Self-service enrolment**: deliberately absent ([ADR 0010](adr/0010-operator-led-enrolment.md)).
- **Client portal**: clients cannot pay online or download agreement PDFs (document download
  is staff-only).
- **Mobile**: push reminders, EAS build profiles and store listings.
- **Tests**: the API's unit tests mock Prisma; the e2e suite needs a database and is not run
  in CI. The web and dashboard apps have no automated tests.
- **Operations**: no uptime monitoring or alerting; one backup path for the database.
