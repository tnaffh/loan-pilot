# 0009. One Google OAuth client; tenant carried in signed state; token returned in the fragment

**Status:** Accepted (November 2026); who a Google sign-in becomes is now decided by the
same rules as an emailed code ([0012](0012-one-sign-in-and-client-self-registration.md)),
so an unknown verified Google address on a lender's page becomes a new client

## Context

Google sign-in existed for invited staff but was never switched on in production, and it had
no notion of which lender a person was signing in to. Clients should be able to use it too.
Google requires every redirect URI to be registered in advance, which rules out a callback
per tenant subdomain.

## Decision

- **One OAuth client, one redirect URI**: `<PUBLIC_API_ORIGIN>/api/auth/google/callback`.
  Tenants are never part of the redirect URI.
- **State**: `GET /api/auth/google?tenant=<slug>` puts the slug in the OAuth `state` as a JWT
  signed with the API's secret, valid ten minutes. The callback rejects a missing, expired or
  forged state, so a crafted callback cannot choose a tenant.
- **Who is signing in** is decided in the callback, in this order:
  1. A staff or platform `User` with that email → staff session. Staff remain invite-only;
     `OAUTH_ALLOWED_DOMAINS`, if set, restricts staff only.
  2. Otherwise, if the state names a tenant and Google reports the email as verified → the
     address is tried as a client of that tenant, exactly like an emailed code
     ([0008](0008-passwordless-borrower-identity.md)).
  3. Otherwise an error code is sent back to the sign-in page (`not_invited`,
     `not_a_client`, `email_unverified`, `tenant_suspended`…).
- **Hand-over**: the API redirects to `<DASHBOARD_URL>/auth/callback#token=<jwt>`. The token
  is in the URL fragment, which browsers do not send to servers, so it stays out of nginx
  logs and `Referer` headers. The page reads it and immediately clears the fragment.
- Google is optional. With `GOOGLE_CLIENT_ID` unset the strategy is not registered and the
  sign-in pages do not show the button (`GET /api/public/sign-in-methods`).

## Consequences

- Adding a tenant needs no change at Google.
- The session token is still a bearer token in `localStorage`; the fragment only protects the
  hand-over. Moving to an httpOnly cookie would be a separate decision.
- A Google address that is both a staff account and a client of the same lender always
  signs in as staff; to reach the client portal that person uses an emailed code.
- The OAuth consent screen names the platform, not the lender.
- Changing the API host means registering the new redirect URI before the switch.
