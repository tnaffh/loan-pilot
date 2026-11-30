# 0003. One database, every tenant-scoped row carries `tenantId`

**Status:** Accepted (June 2026)

## Context

The platform serves many lenders. The options were a database per tenant, a schema per
tenant, or shared tables with a tenant column. Lenders are small (hundreds to low thousands
of loans), the team is small, and migrations run on every deploy.

## Decision

One PostgreSQL database and one schema. Every tenant-scoped table has a `tenantId` column,
and every service query filters on it. Authenticated routes take the tenant from the session
(`@CurrentUser()` → `requireTenantId(user)`); public routes resolve it from the `x-tenant`
header (see [0005](0005-tenant-sites-by-host.md)). Platform operators have `tenantId = null`
and reach tenant data only through the `platform` module.

## Consequences

- One migration, one backup, one connection pool. Enrolling a tenant is an insert, not
  provisioning.
- Isolation is enforced in application code, not by the database. A query that forgets
  `tenantId` leaks across lenders, so reviews must check it, and uniqueness that should be
  per-lender is declared per-lender (`@@unique([tenantId, idNumber])`).
- `User.email` is the exception: it is unique across the whole platform, because staff sign
  in with it before any tenant is known. [0008](0008-passwordless-borrower-identity.md)
  explains how client logins avoid that constraint.
- A tenant cannot be restored on its own from a backup; a per-tenant export would have to be
  written. Row-level security is a possible later hardening and would not change this model.
