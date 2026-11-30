# 0005. A tenant's public site is chosen by the request host

**Status:** Accepted (November 2026)

## Context

The web app was a single site for one lender (Raccoons), with its name, contacts and SEO
hard-coded and a `DEFAULT_TENANT_SLUG` deciding where applications went. Every lender now
needs its own landing and apply site, live the moment it is enrolled, and some will bring
their own domain. The platform will eventually have its own domain; until then it runs on
Raccoons' domain.

## Decision

One web deployment serves every lender. Which lender is decided by the `Host` header:

1. A domain a tenant brought (`Tenant.customDomain`, stored bare; `www.` is ignored) → that
   tenant. This is checked first, so it wins even over the platform root.
2. The platform root domain (`PLATFORM_ROOT_DOMAIN`) → the platform's own marketing page.
3. `<slug>.<root>` → the tenant with that slug. Only a single label counts, and a fixed list
   of reserved labels (`www`, `api`, `pilot`, `app`, `mail`…) can never be a tenant.
4. Anything else → 404.

The shape of a host is classified by a pure domain function (`classifyHost`); whether a
tenant owns it is one API lookup, `GET /api/public/site?host=`, which returns the public
description of the site (`PublicSite`). The web app's proxy rewrites each request to an
internal `/sites/[host]/…` tree and server components fetch that description with a
60-second cache. Browser calls from a tenant site name their lender in an `x-tenant` header.

CORS cannot be an env list any more: the API allows the platform root and its subdomains,
every tenant-brought domain (cached for a minute) and explicit `CORS_ORIGINS`.

With `PLATFORM_ROOT_DOMAIN` unset the API runs single-site: any host that is not a tenant's
own domain shows `DEFAULT_TENANT_SLUG`. That keeps old deployments and the mobile app working.

## Consequences

- Enrolling a tenant needs no deploy, no DNS change and no certificate: a wildcard DNS record
  and wildcard certificate cover `*.<root>`.
- A tenant's own domain does need per-domain work (DNS, an nginx server name, a certificate).
  See `docs/INFRASTRUCTURE.md`.
- Because rule 1 beats rule 2, the platform can run on a lender's domain: today
  `raccoonsfinance.com` is both the platform root and Raccoons' own domain, so the apex shows
  Raccoons and other lenders get `<slug>.raccoonsfinance.com`. Moving to a dedicated platform
  domain is a change of `PLATFORM_ROOT_DOMAIN` and DNS, not of code. Tenant slugs then move
  to the new root; sites on a tenant's own domain do not move at all.
- The slug is part of a public address and of links people have saved, so it cannot be
  changed after enrolment.
- Site changes take up to a minute to appear (the web process caches lookups), and a suspended tenant's site
  answers with a plain "unavailable" page rather than a 404.
- Nothing tenant-specific may be hard-coded in the web app's root: metadata, sitemap, robots
  and icons all come from the resolved site.
