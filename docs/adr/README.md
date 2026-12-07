# Architecture decision records

One file per decision that shaped LoanPilot and would be expensive to rediscover. Each says
what was decided, why, and what it costs. Read the ones marked **Accepted** as how the system
works today.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-monorepo-with-framework-free-domain.md) | One monorepo; business rules in a framework-free domain package | Accepted |
| [0002](0002-money-as-integer-cents.md) | Money is integer Namibian Dollar cents everywhere | Accepted |
| [0003](0003-shared-database-tenant-id.md) | One database, every tenant-scoped row carries `tenantId` | Accepted |
| [0004](0004-self-hosted-compose-deploy.md) | Self-hosted Docker Compose, images built in CI, secrets in Secret Manager | Accepted |
| [0005](0005-tenant-sites-by-host.md) | A tenant's public site is chosen by the request host | Accepted |
| [0006](0006-landing-page-templates.md) | Landing pages are code-defined templates; some are exclusive to one tenant | Accepted |
| [0007](0007-one-portal-host.md) | One portal host for every tenant, branded per tenant at sign-in | Accepted, amended by 0012 |
| [0008](0008-passwordless-borrower-identity.md) | Clients sign in without passwords and are identified per lender | Accepted, amended by 0012 |
| [0009](0009-google-sign-in.md) | One Google OAuth client; tenant carried in signed state; token returned in the fragment | Accepted |
| [0010](0010-operator-led-enrolment.md) | Lenders are enrolled by a platform operator, not by self-service signup | Accepted |
| [0011](0011-dashboard-charts.md) | Dashboard charts: one job per chart, a validated palette, no dual axes | Accepted |
| [0012](0012-one-sign-in-and-client-self-registration.md) | One sign-in for everyone; clients register themselves; applying needs an account | Accepted |

## Writing a new one

Copy the shape of an existing record: **Status**, **Context**, **Decision**, **Consequences**
(including what gets harder). Number it next in sequence. If a decision is reversed, do not
edit the old record: mark it `Superseded by NNNN` and write the new one.
