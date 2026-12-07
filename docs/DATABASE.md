# Database

PostgreSQL 16, one database (`loanpilot`), one schema (`public`), accessed only through
Prisma 6 from `apps/api`. This is the map of what is stored and the rules for changing it.
The schema itself is the reference: `apps/api/prisma/schema.prisma`.

## Where it runs

| Environment | Instance | How the API connects |
| --- | --- | --- |
| Local | Docker container `loanpilot-postgres` (`pnpm db:up`), port **5544**, user/password/db `loanpilot` | `DATABASE_URL` over TCP |
| Production | The droplet's own PostgreSQL 16, role and database `loanpilot` | Unix socket `/var/run/postgresql`, mounted into the `api` container; `connection_limit=10` |
| CI | None: unit tests mock Prisma. The e2e suite (`test:e2e`) needs a database and is run by hand | — |

Production Postgres listens on loopback only and accepts the app through one `pg_hba.conf`
line scoped to the `loanpilot` role and database. Details and the `psql`/`.pgpass` notes are
in [`deploy/README.md`](../deploy/README.md).

## Conventions

- **Tenancy.** Every tenant-scoped table has `tenantId`, and every query filters on it
  ([ADR 0003](adr/0003-shared-database-tenant-id.md)). Child tables without the column
  (schedule items, addresses, references, documents) are reached only through a parent that
  has it.
- **Money** is integer N$ cents in `Int` columns ([ADR 0002](adr/0002-money-as-integer-cents.md)).
  Rates are `Float` fractions (`0.3` = 30%).
- **Ids** are `cuid()` strings.
- **Enums** are Postgres enums whose values match the domain's string enums exactly
  (`packages/domain/src/enums.ts`). Change both together. A few status-like columns are plain
  strings validated in the domain instead (`Borrower.status`, `Tenant.siteTemplate`,
  `TenantSettings.aiProvider`), so adding a value needs no migration.
- **JSON columns** hold shapes owned by the domain and validated there, not by the database:
  `Tenant.siteContent`, `RegulatoryReturn.figures`, `AuditEvent.changes`, `AiReview.report`.
- **Files** are never stored in the database. Columns such as `Tenant.logoUrl`,
  `TenantSettings.companyStamp` and `Document.url` hold storage keys resolved by
  `StorageService` (local disk in development, DigitalOcean Spaces in production).
- **Secrets at rest**: AI provider keys are AES-256-GCM encrypted (`SecretBox`, key from
  `SECRETS_KEY`). Passwords are bcrypt hashes. Invite and reset tokens and sign-in codes are
  stored only as hashes.

## Tables

### Platform and tenants

| Table | What a row is | Notes |
| --- | --- | --- |
| `Tenant` | One lender | `slug` is unique and is the subdomain; `customDomain` is unique; `siteTemplate` + `siteContent` drive the public site; `status` (`trial`/`active`/`suspended`) gates sign-in and the site; `plan` is a label only |
| `TenantSettings` | One per tenant: fees and levies, rates, opening and bank balances, legal identity, principal officer's signature/initials, company stamp, chosen AI provider | Created lazily on first read, or at enrolment |
| `LoanProduct` | A named rate plan | One per tenant can be `isDefault`; deactivate rather than delete |
| `Role` | A permission set within a tenant | Two system roles per tenant (`administrator`, `staff`) plus custom ones; permission keys come from the domain catalogue |
| `Invoice` | Platform billing invoice | Present in the schema, **unused**: there is no billing yet |

### People and sign-in

| Table | What a row is | Notes |
| --- | --- | --- |
| `User` | A login: platform operator (`tenantId` null), lender staff, or a client | `email` unique platform-wide (staff); `(tenantId, phone)` unique (client SMS sign-in); `borrowerId` unique links a client login to its borrower |
| `AuthAccount` | An external identity attached to a user | `google` + Google subject for staff; `email` + `<tenantId>:<address>` for client email sign-in ([ADR 0008](adr/0008-passwordless-borrower-identity.md)); `(provider, providerAccountId)` unique |
| `PhoneOtp` | One issued code, SMS or email: sign-in, or confirming an existing account is yours | Exactly one of `phone` / `email` is set; `tenantId` is null for a staff code requested from the plain sign-in page (deleting a tenant cascades, so a lender's code can never become a staff code); only a peppered hash of the code is stored; rows are also the rate-limit log. Safe to prune rows older than a day |
| `ClientProfile` | What a new client said about themselves at sign-up, before the lender has a borrower record | One per login; `(tenantId, idNumber)` unique; `phoneKey` is unverified and never becomes a sign-in identity. Prefills applications and catches a second sign-up by the same person ([ADR 0012](adr/0012-one-sign-in-and-client-self-registration.md)) |

### Lending

| Table | What a row is | Notes |
| --- | --- | --- |
| `Borrower` | A client of one lender | `(tenantId, idNumber)` unique; `phoneKey` is the E.164 form used to match sign-ins |
| `BorrowerAddress`, `BorrowerBankAccount` | Address / bank account history | At most one active row per borrower, enforced by a partial unique index (below) |
| `BorrowerReference` | Personal references, copied from the application at approval | |
| `ApplicationDraft` | A client's unfinished application, saved as they type | One per login; `data` is the form's answers without signatures, consents or files; deleted on submit ([ADR 0012](adr/0012-one-sign-in-and-client-self-registration.md)) |
| `LoanApplication` | A submitted application (client portal, mobile app or staff-captured) | Carries its quote and affordability result; `userId` is the client login that applied (null for staff-captured and older ones); approval creates or links the borrower and the loan, and links that login |
| `ApplicationReference` | References on an application | |
| `Loan` | A loan and its current position (balance, status, next due date, calculation method) | Origination inputs are kept so a loan can be re-derived when its method changes |
| `RepaymentScheduleItem` | One instalment | `(loanId, number)` unique |
| `LoanRenewal` | One automatic renewal of a monthly-renewal loan | Derived: replaced whenever the loan is recalculated |
| `Payment` | Money received against a loan | The cash ledger for collections |
| `Document` | A stored file attached to an application, borrower and/or loan | ID copies, payslips, statements, signatures, generated agreements |

### Finance and reporting

| Table | What a row is |
| --- | --- |
| `Expense` | An operating cost, or an owner drawing (`kind`) |
| `Investment` | Capital put in by an owner |
| `Income` | Other income |
| `RegulatoryReturn` | The manually entered figures of one NAMFISA quarterly return (`(tenantId, period)` unique) |
| `AuditEvent` | Append-only record of a data correction, with before/after values |

`Loan`, `Payment`, `Expense`, `Investment` and `Income` carry an `externalRef` unique per
tenant. It exists for the one-off import of Raccoons' historic register and makes that import
idempotent.

### AI review

| Table | What a row is |
| --- | --- |
| `AiProviderCredential` | A lender's encrypted API key for one AI provider |
| `AiReview` | One AI document review of an application or borrower, with its report |

## Constraints the Prisma schema cannot express

These live only in migration SQL. Prisma will not recreate them from `schema.prisma`, and
`prisma migrate dev` may offer to drop them if it thinks they are drift — do not accept that.

```sql
CREATE UNIQUE INDEX "BorrowerAddress_active_per_borrower"
  ON "BorrowerAddress"("borrowerId") WHERE "isActive";
CREATE UNIQUE INDEX "BorrowerBankAccount_active_per_borrower"
  ON "BorrowerBankAccount"("borrowerId") WHERE "isActive";
```

## Deleting

Most relations to `Tenant`, `Borrower` and `Loan` are `RESTRICT` (Prisma's default): a tenant
or a borrower with loans cannot be deleted by accident. Cascades are limited to true
children: a loan's schedule, renewals and payments; a borrower's addresses, bank accounts
and references; an application's references and documents; a user's auth accounts. There is
no "delete tenant" feature; a tenant is suspended instead.

## Changing the schema

```bash
# edit apps/api/prisma/schema.prisma, then
pnpm --filter @loan-pilot/api prisma:migrate     # creates and applies a migration locally
pnpm --filter @loan-pilot/api prisma:generate    # regenerate the client
```

Rules that have each been learned the hard way:

1. **Migrations are applied automatically in production** by the `api` container when it
   starts (`prisma migrate deploy`). There is no manual step and no `migrate down`.
2. **Keep each migration backward-compatible for one release** (expand → deploy → contract).
   Rolling the image back must still work against the newer schema: add columns as nullable
   or with a default, and drop or rename only in a later release.
3. **Never edit a migration that has been deployed.** Write a new one.
4. **Data fixes belong in migrations** when production must have them (see
   `20261001100000_repair_imported_register_dates` and the Raccoons row in
   `20261130140000_tenant_sites`). Write them to be safe on a database where the rows do not
   exist.
5. **A new tenant-scoped model must be added to the `deleteMany` block in
   `prisma/seed.ts`**, in dependency order, or `db:seed` fails on a foreign key.
6. **Mirror enum changes** in `packages/domain/src/enums.ts`.
7. **Production is never re-imported or re-seeded.** `prisma/seed.ts` wipes every table; it
   is for development only. `prisma/import-raccoons.ts` was a one-off.

### Migration history

| Migration | What it did |
| --- | --- |
| `20260612092800_init` | Tenants, users, borrowers, loans, schedule, applications, documents, invoices |
| `20260617120000_add_payments_expenses_fees` … `20260618110000_refunds_to_drawings_and_investments` | Payments, expenses, fees, loan notes, lifecycle reasons, drawings and investments |
| `20260618130000_normalize_borrower_bank_address_documents` | Address and bank account history tables; the partial unique indexes |
| `20260619161827_users_and_oauth` | User status, invitations, `AuthAccount` |
| `20260622141349_audit_and_cancel` | `AuditEvent`, loan cancellation |
| `20260623121149_rates_levies_products` … `20260623144957_documents_income_balance` | Fee settings, rate plans, monthly rate, income, opening balance |
| `20260701110430_custom_roles` | `Role` and granular permissions |
| `20260701122358_loan_disbursement_collexia`, `20260701123000_borrower_collexia_client_no` | Disbursement and Collexia tracking |
| `20260714093311_signed_agreements`, `20260723101942_collateral_fields` | Signatures, agreements, collateral |
| `20260902120000_regulatory_reports` | `RegulatoryReturn` |
| `20260922125954_initials_and_principal_officer` | Officer signature, initials, stamp |
| `20260930120000_borrower_phone_otp` | `PhoneOtp`, phone keys |
| `20261001100000_repair_imported_register_dates` | In-place repair of mis-parsed imported dates |
| `20261001120000_loan_waiver`, `20261001130000_bank_balance` | Waivers; bank balance for reconciliation |
| `20261013083948_ai_review`, `20261027152905_ai_review_options` | AI review |
| `20261117145839_loan_interest_methods` | Per-loan calculation methods, renewals |
| `20261130140000_tenant_sites` | `Tenant.customDomain`, `siteTemplate`, `siteContent`; email sign-in codes |
| `20261207143033_client_accounts` | `ClientProfile`; `LoanApplication.userId`; `PhoneOtp.tenantId` nullable |
| `20261207144944_application_drafts` | `ApplicationDraft` |

## Seed data (development)

`pnpm --filter @loan-pilot/api db:seed` **deletes everything** and creates three tenants
(`rfs`, `kala`, `namib`), their roles, a few borrowers, loans and applications. Every seeded
user has the password `password123`:

| Email | Role |
| --- | --- |
| `ops@loanpilot.na` | Platform operator |
| `admin@raccoons.na` | Lender administrator (RFS) |
| `staff@raccoons.na` | Lender staff (RFS) |
| `helena@email.na` | Client (RFS) |

Anyone can sign in with a code at `http://localhost:3001/login?tenant=rfs` (or another
lender's slug): a seeded borrower's email (for example `helena.k@email.na`) opens their
loans, and any other address creates a new client. Without a mail key the code is written to
the API log.

## Backups and restore

`deploy/scripts/pg-backup.sh` takes a custom-format `pg_dump`, verifies it by reading its
table of contents, uploads it to the Spaces bucket `raccoonsfinance-loanpilot-backups` and
keeps seven days locally in `/root/loanpilot-backups/`. It runs nightly at 02:15 from root's
crontab and before every deploy (a failed dump aborts the deploy).

This is the only backup of the loan book. To restore:

```bash
pg_restore -h /var/run/postgresql -U loanpilot -d loanpilot --clean --if-exists \
  /root/loanpilot-backups/loanpilot-<label>-<stamp>.dump
```

Restore into a scratch database first when there is time, and test a restore periodically.
Documents are not in the dump: they are in the Spaces bucket `raccoonsfinance-loanpilot`.

## Looking at the data

```bash
pnpm --filter @loan-pilot/api prisma:studio                       # local, in the browser
docker exec -it loanpilot-postgres psql -U loanpilot loanpilot    # local psql
psql -h /var/run/postgresql -U loanpilot -d loanpilot             # production, on the box
```

Production holds identity documents and financial records of real people. Query it only for a
reason, and never copy it to a development machine.
