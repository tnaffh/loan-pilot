# 0007. One portal host for every tenant, branded per tenant at sign-in

**Status:** Accepted (November 2026); sign-in page amended by
[0012](0012-one-sign-in-and-client-self-registration.md): there is no longer a client/staff
choice, and the page is a centred card

## Context

Staff and clients of every lender use the dashboard app (staff get the management console,
clients get the client portal). It could be served per tenant (`<slug>.<root>/portal`) or
from one host. The dashboard is a client-rendered app whose API URL and own URL are baked in
at build time, and it stores the session token in `localStorage`, which is per origin.

## Decision

The dashboard runs on one host (`DASHBOARD_URL`). A lender's site links to
`<DASHBOARD_URL>/login?tenant=<slug>`. The sign-in page fetches that lender's public branding
(`GET /api/public/sites/:slug`) and shows their name, colour, logo and licence line, with two
paths: "I'm a client" and "I work here". The slug is remembered on the device so later visits
are branded too; `?tenant=none` forgets it. Without a tenant the page is the plain LoanPilot
staff sign-in.

The slug on the sign-in page is branding and the lender a client code is requested from. It
grants nothing: the API decides who a session belongs to.

## Consequences

- One deployment, one origin for CORS and OAuth redirects, and one place a session lives.
- The address bar shows the platform host, not the lender's, once a client signs in. Lenders
  who want their own domain end to end would need the dashboard served per host, which this
  decision does not rule out but does not provide.
- A person who is staff at one lender and a client of another uses the same page with
  different tabs; the two identities are separate users (see
  [0008](0008-passwordless-borrower-identity.md)).
- Invitation and password-reset emails link to the plain host and are LoanPilot-branded.
