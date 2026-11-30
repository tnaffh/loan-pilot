# 0006. Landing pages are code-defined templates; some are exclusive to one tenant

**Status:** Accepted (November 2026)

## Context

Each lender needs a credible public site without the platform becoming a website builder.
Raccoons already has a bespoke multi-page site that must stay theirs alone.

## Decision

Templates are React components in `apps/web`, listed in one catalogue in the domain
(`SITE_TEMPLATES` in `packages/domain/src/site.ts`). A tenant stores the id of its template
(`Tenant.siteTemplate`) and a small JSON object of wording (`Tenant.siteContent`, validated
by `siteContentSchema`): tagline, headline, introduction, about text, WhatsApp number, hours
and which loan types to advertise. Everything else a template shows comes from data the
lender already maintains: name, brand colour, logo, licence number and contact details.

A template may be marked `exclusiveToSlug`. `resolveSiteTemplate()` is the only way a stored
value becomes a template, and it falls back to the default for unknown values and for
templates the tenant may not use. So a stale or tampered row can never render another
lender's exclusive site; `rfs` is exclusive to the tenant with slug `rfs`.

The shared templates today are `trust`, `fintech` and `bold`. Lenders pick one under
Settings → Website; an operator picks the starting one at enrolment.

## Consequences

- Adding a template is a code change and a deploy: a component, a catalogue entry and a
  thumbnail in the dashboard picker. That is deliberate; templates are designed, not assembled.
- Lenders can change wording but not layout. Blank fields use the template's standard wording,
  so a new lender's site is complete before they touch it.
- Content is a JSON column validated in the domain, not columns: a new field is a schema
  entry, not a migration. Malformed stored content degrades to defaults rather than failing
  the page.
- The loan calculator on every template prices with the domain's `quoteWithPricing` against
  that tenant's live rates, so a site cannot advertise a price the lender does not charge.
