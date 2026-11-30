# 0010. Lenders are enrolled by a platform operator, not by self-service signup

**Status:** Accepted (November 2026)

## Context

A lender on LoanPilot issues regulated credit under a NAMFISA licence, publishes a public
site on the platform's domain and takes applications containing identity documents. An open
signup form would let anyone publish a lending site under the platform's name.

## Decision

Only a platform operator can create a tenant, from Lenders → Enrol lender in the dashboard
(`POST /api/platform/tenants`). One transaction creates:

- the tenant, on a trial, with its slug, brand colour and landing-page template;
- default fee settings and a default 30% rate plan, so the public calculator and apply form
  price correctly from the first minute;
- the two system roles (administrator, staff) from the domain's permission catalogue;
- the first administrator, invited by email with a seven-day, single-use link.

The operator can re-send that invitation, change plan and status, and attach a custom domain.
Suspending a tenant signs out its staff and clients on their next request, refuses new
applications and sign-in codes, and takes its site offline; nothing is deleted.

## Consequences

- Every lender on the platform was put there by someone accountable. Checking the lender's
  licence is a human step before enrolment and is not recorded by the system.
- Enrolment does not scale past what operators can do by hand; a request form that feeds an
  operator queue could be added without changing this decision.
- The public site is live as soon as the tenant exists, before the administrator has entered
  a licence number or contact details. The templates cope with those being blank, but an
  operator should enrol when the lender is ready to fill them in.
- There is no billing: `plan` is a label and the `Invoice` table is unused.
