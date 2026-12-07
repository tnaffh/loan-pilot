# Infrastructure

What LoanPilot runs on, which hostname reaches what, and how to change it. Day-to-day
deployment, rollback and backup commands are in the runbook, [`deploy/README.md`](../deploy/README.md);
the data model is in [`DATABASE.md`](DATABASE.md); the reasons behind the shape are in
[`adr/`](adr/README.md).

_State as of 30 November 2026._

## At a glance

```
                              Plesk nginx :443 (TLS, Let's Encrypt)
                              The-Moon · 209.38.142.182 · DigitalOcean sfo3
 raccoonsfinance.com ─┐
 www.raccoonsfinance ─┤
 <slug>.raccoonsfin… ─┴─▶ 127.0.0.1:3000  web        every lender's site, chosen by Host
 pilot.raccoonsfin…  ───▶ 127.0.0.1:3001  dashboard  staff console + client portal
 api.raccoonsfin…    ───▶ 127.0.0.1:4000  api        NestJS
                                            │   ▲
                              web ──────────┘   │ http://api:4000/api (compose network):
                              "which lender is this host?"
                                            │
                                            ├─ Unix socket → host PostgreSQL 16 (db loanpilot)
                                            ├─ DigitalOcean Spaces sfo3 (documents, presigned URLs)
                                            ├─ Resend (email: invitations, resets, sign-in codes)
                                            ├─ Google OAuth (sign-in)
                                            └─ AI provider chosen by each lender (document review)

 GitHub Actions ──build──▶ GHCR images ──ssh──▶ docker compose up
        └── reads secrets from GCP Secret Manager (Workload Identity Federation)
```

Three containers, one database, one bucket. The droplet is shared with other products
(sendhub, city-pilot, smartcity); LoanPilot's containers bind to loopback only.

## Hostnames

| Host | Serves | Decided by |
| --- | --- | --- |
| `raccoonsfinance.com`, `www.` | Raccoons' site | `Tenant.customDomain = 'raccoonsfinance.com'` |
| `<slug>.raccoonsfinance.com` | That lender's site | `PLATFORM_ROOT_DOMAIN` + the tenant's slug; wildcard DNS and certificate (below) |
| `pilot.raccoonsfinance.com` | Dashboard: staff console, client portal, all sign-in pages | `DASHBOARD_URL` |
| `api.raccoonsfinance.com` | API | `PUBLIC_API_ORIGIN` |
| `send.raccoonsfinance.com` | Resend sending subdomain (DNS only) | Resend |

How a host becomes a lender is [ADR 0005](adr/0005-tenant-sites-by-host.md). The short
version: a tenant's own domain wins, then the platform root shows the platform page, then
`<slug>.<root>`. Because Raccoons owns the apex as its own domain, the apex shows Raccoons
even though it is also the platform root, and the platform's own landing page is not
reachable in production until the platform has a domain of its own.

Labels that can never be a lender's slug are listed in `RESERVED_SLUGS`
(`packages/domain/src/site.ts`). It includes every name that already has a DNS record in the
zone (`www`, `api`, `pilot`, `mail`, `webmail`, `send`, `ftp`, `ns1`, `ns2`, `ipv4`). When a
new platform hostname is added to DNS, add its label there too.

## Containers and their configuration

Defined in `deploy/docker-compose.yml`; images are `ghcr.io/tnaffh/loan-pilot/{api,web,dashboard}:<git-sha>`.

### `api` (port 4000)

Runtime configuration, from `/root/loanpilot/.env` (written by CI from Secret Manager).
`deploy/.env.example` documents every variable; the ones that shape the platform:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres over the mounted Unix socket |
| `JWT_SECRET` | Signs session tokens, sign-in code hashes and the Google `state` |
| `SECRETS_KEY` | Encrypts stored AI provider keys (falls back to `JWT_SECRET`) |
| `PLATFORM_ROOT_DOMAIN` | The domain lender sites hang off. Unset = single-site mode |
| `SITE_URL_TEMPLATE` | Optional override of `https://{slug}.{root}` (development sets a port) |
| `DEFAULT_TENANT_SLUG` | Tenant for requests that name none (the mobile app) |
| `PUBLIC_API_ORIGIN` | The API's public origin; base of the Google redirect URI and of logo URLs |
| `DASHBOARD_URL` | Where invitation, reset, sign-in and post-Google links point |
| `CORS_ORIGINS` | Extra allowed browser origins. Tenant sites are allowed automatically |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_ALLOWED_DOMAINS` | Google sign-in (below) |
| `RESEND_API_KEY`, `MAIL_FROM` | Email. Without the key, emails are logged, not sent |
| `SMS_PROVIDER` | `log` only: no SMS vendor yet |
| `STORAGE_DRIVER`, `S3_*` | Documents in Spaces |

### `web` (port 3000)

One image serves every lender and the platform page. It has almost no configuration because
it asks the API what to show:

| Variable | When | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Build | The API as browsers reach it (calculator, apply form) |
| `API_INTERNAL_URL` | Runtime | The API as the web server reaches it: `http://api:4000/api` on the compose network |
| `PLATFORM_CONTACT_EMAIL` | Runtime | "Talk to us" address on the platform page; empty hides it |

It decides the lender from the `Host` header, so nginx **must** pass it through
(`proxy_set_header Host $host`). Host lookups are cached in the web process for 60 seconds: a
change to a lender's template or wording, a new custom domain, or a suspension takes up to a
minute to show. A "no such site" answer is kept for only five seconds, and if the API is
unreachable the last good answer keeps being served.

### `dashboard` (port 3001)

| Variable | When | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Build | The API as browsers reach it |
| `NEXT_PUBLIC_DASHBOARD_URL` | Build | Its own origin (metadata only) |

Both `NEXT_PUBLIC_*` values are baked into the images by `.github/workflows/deploy.yml`.
Changing an API or dashboard hostname means rebuilding, not editing `.env`.

## Tenant subdomains

Applied on 30 November 2026. Every `<slug>.raccoonsfinance.com` resolves to the droplet, is
covered by a wildcard certificate and is proxied to the web container, so a newly enrolled
lender's site works with no server change.

What exists on the server:

| Piece | Detail |
| --- | --- |
| DNS | `*.raccoonsfinance.com. A 209.38.142.182`, written by Plesk when the wildcard subdomain was created. Names with their own record (`api`, `pilot`, `mail`, `webmail`, `send`…) are unaffected: a wildcard only answers for names with none |
| Plesk subdomain | `*` under `raccoonsfinance.com` (shown as `*.raccoonsfinance.com`; its config directory is `/var/www/vhosts/system/_.raccoonsfinance.com/`) |
| Certificate | The apex certificate "Lets Encrypt raccoonsfinance.com" is now a wildcard: `raccoonsfinance.com` + `*.raccoonsfinance.com` (which covers `www`). It is assigned to both the apex and the wildcard subdomain. `api` and `pilot` keep their own certificates |
| nginx | `deploy/nginx/tenant-sites.conf` installed as the wildcard subdomain's `vhost_nginx.conf` |

How it was done, for the next domain (commands as they actually worked on this box):

```bash
# 0. Always first: this zone carries Google Workspace mail and the Resend records.
plesk bin dns --info raccoonsfinance.com > /root/zone-$(date +%F).txt

# 1. Wildcard subdomain. Plesk adds the wildcard A record itself.
plesk bin subdomain --create '*' -domain raccoonsfinance.com \
  -www-root wildcard.raccoonsfinance.com -ssl true
plesk bin dns --info raccoonsfinance.com | diff /root/zone-<date>.txt -   # only the A record

# 2. Wildcard certificate. SSL It! refuses to issue ON a wildcard subdomain
#    ("SslIt extension is not available"), so reissue the PARENT's certificate
#    as a wildcard. DNS-01 challenge; Plesk publishes the TXT record itself.
plesk ext sslit --certificate -issue -domain raccoonsfinance.com \
  -secure-domain -secure-www -wildcard -challenge dns
dig +short TXT _acme-challenge.raccoonsfinance.com @8.8.8.8                # wait for it
plesk ext sslit --certificate -issue -domain raccoonsfinance.com \
  -secure-domain -secure-www -wildcard -challenge dns -continue

# 3. Point the wildcard subdomain at that certificate.
plesk bin subdomain --update '*' -domain raccoonsfinance.com \
  -certificate-name 'Lets Encrypt raccoonsfinance.com'
#    (prints a PHP error, "tryProcessCommand() on null", but does apply; confirm with
#     plesk bin site --info '*.raccoonsfinance.com' | grep Certificate)

# 4. nginx.
cp tenant-sites.conf /var/www/vhosts/system/_.raccoonsfinance.com/conf/vhost_nginx.conf
plesk sbin httpdmng --reconfigure-domain '*.raccoonsfinance.com'
```

Checks worth repeating after any change here:

```bash
curl -sI https://<a-real-slug>.raccoonsfinance.com/ | head -1    # 200
curl -sI https://no-such-lender.raccoonsfinance.com/ | head -1   # 404
curl -sI https://raccoonsfinance.com/ | head -1                  # 200, still Raccoons
dig +short MX raccoonsfinance.com                                # smtp.google.com
```

The wildcard certificate renews through SSL It! like the others, using the DNS challenge. If
a renewal fails with "Order … is gone (HTTP 404)", delete the stale order file under
`/opt/psa/var/modules/letsencrypt/orders/` and retry. Backups of the zone from before and
after this change are in `/root/zone-*.txt` on the server.

## Bringing a lender's own domain

1. The lender points `example.com` and `www.example.com` at `209.38.142.182` (A records, or
   a CNAME for `www`).
2. Add the domain in Plesk as an alias-free domain with no hosting content, issue its
   Let's Encrypt certificate, and install `deploy/nginx/tenant-sites.conf` as its
   `vhost_nginx.conf`.
3. In the dashboard: Lenders → the lender → **Own domain** → `example.com` → Save. The API
   starts answering for the domain and allows it in CORS within a minute.
4. Verify `https://example.com/` shows the lender and that the apply form submits.

The lender's `<slug>.<root>` address keeps working alongside. Remove the domain by clearing
the field; then remove it from Plesk.

## Moving the platform to its own domain

The platform is built on `raccoonsfinance.com` for now. When a dedicated domain is ready
(written here as `platform.example`):

1. DNS: `platform.example` and `*.platform.example` → the droplet; add `app.` and `api.`
   (or keep the `pilot.`/`api.raccoonsfinance.com` hosts and skip steps 3–4).
2. Plesk: the apex, the wildcard subdomain and certificates, with
   `deploy/nginx/tenant-sites.conf` on both.
3. Env secret: `PLATFORM_ROOT_DOMAIN=platform.example`, and if the dashboard and API move,
   `DASHBOARD_URL`, `PUBLIC_API_ORIGIN` and `MAIL_FROM` as appropriate.
4. If the API or dashboard host changes: update the `NEXT_PUBLIC_*` build args in
   `.github/workflows/deploy.yml`, **register the new redirect URI on the Google OAuth client
   before deploying**, and keep the old hosts proxying for a while so existing sessions and
   emailed links keep working.
5. Deploy. `platform.example` now shows the platform page and every lender is at
   `<slug>.platform.example`.
6. Raccoons is unaffected: it is served by its own domain, not by a platform subdomain.
   Other lenders' old `<slug>.raccoonsfinance.com` addresses stop resolving to them once the
   root changes; tell them their new address, or keep redirects in nginx for a while.

No code changes are needed for any of this.

## Google sign-in

| | |
| --- | --- |
| GCP project | `raccoons-loan-pilot` |
| OAuth client | "Web client 1" (web application), `991633463875-lqs21is3rd4pfc8sskqk38mitvlqnh9u.apps.googleusercontent.com` |
| Consent screen | External, **in production**, app name "Raccoons Loan Pilot" |
| Scopes | `email`, `profile` (non-sensitive: no Google verification needed) |
| Redirect URIs | `https://api.raccoonsfinance.com/api/auth/google/callback`, `http://localhost:4000/api/auth/google/callback` |
| Client secret | Secret Manager `loanpilot-google-client-secret`, and inside the production env |

The flow and its rules are [ADR 0009](adr/0009-google-sign-in.md). Staff must already be
invited; clients are matched on the email their lender has on file. The consent screen names
the platform, not the lender; to change its name or add a logo use Google Auth Platform →
Branding (a logo triggers Google's brand verification).

Google sign-in is off whenever `GOOGLE_CLIENT_ID` is empty: the buttons disappear and
`/api/auth/google` redirects back with `google_disabled`.

## Email and SMS

- **Email** goes through Resend from `no-reply@send.raccoonsfinance.com`: staff invitations,
  password resets, agreement copies and client sign-in codes. The sending subdomain's SPF and
  DKIM records live in the Plesk-hosted zone. A missing `RESEND_API_KEY` fails silently (emails
  are logged), so after any env change send a real invitation.
- **SMS** has no vendor. `SmsService` has one transport, `log`. In production the sign-in page
  therefore offers clients email codes and Google only; the mobile app's SMS sign-in cannot
  work until a vendor is added (one `SmsProvider` class plus its keys).

## Secrets

GCP Secret Manager, project `raccoons-loan-pilot`, is the source of truth. Nothing else runs
in that project.

| Secret | Contents |
| --- | --- |
| `loanpilot-production-env` | The whole production `.env` for the stack |
| `loanpilot-deploy-ssh-key` | CI's SSH key for the droplet |
| `loanpilot-ghcr-token` | Read-only token the droplet pulls images with |
| `loanpilot-google-client-secret` | Google OAuth client secret (also inside the env) |
| `loanpilot-jwt-secret`, `loanpilot-db-url`, `loanpilot-resend-key` | Kept from the Cloud Run era; the env secret is what is used |

CI overwrites `/root/loanpilot/.env` on every deploy, so change configuration by adding a
version to `loanpilot-production-env` (commands in `deploy/README.md`), never by editing the
server. A new version takes effect on the next deploy.

## Build and deploy

Push to `main` → CI (`build`, `typecheck`, `lint`, `format:check`, `test`) → if green, the
`deploy` workflow builds the three images, pushes them to GHCR tagged with the commit SHA,
writes the env file, takes a database dump and rolls the containers; it then waits for the
API's health check. Migrations are applied by the `api` container as it starts. Rollback is
re-pointing `IMAGE_TAG`. All of it is in `deploy/README.md` and
[ADR 0004](adr/0004-self-hosted-compose-deploy.md).

The web container cannot show a site it has never looked up while the API is down. During a
rollout both restart together, so a lender's site can answer "not found" for the few seconds
until the new API is up; it recovers by itself within five seconds of the API answering.

## Local development

```bash
pnpm install
pnpm db:up
pnpm --filter @loan-pilot/api prisma:migrate
pnpm --filter @loan-pilot/api db:seed
pnpm dev            # api :4000, web :3000, dashboard :3001
```

| Address | Shows |
| --- | --- |
| `http://localhost:3000` | The platform page |
| `http://rfs.localhost:3000` | Raccoons (template `rfs`) |
| `http://kala.localhost:3000`, `http://namib.localhost:3000` | The other seeded lenders (`bold`, `fintech`) |
| `http://localhost:3001` | Dashboard; `…/login?tenant=rfs` for a lender-branded sign-in |

`*.localhost` resolves to the local machine in current browsers with no hosts-file entry.
`apps/api/.env` needs `PLATFORM_ROOT_DOMAIN="localhost"` and
`SITE_URL_TEMPLATE="http://{slug}.localhost:3000"` (both are in `.env.example`). To sign in as
a client, request a code for any email on a lender's sign-in page (a seeded borrower's
email opens their loans, any other address creates a new client); the code is printed in
the API log.

## Known gaps

- The droplet's disk was 94% full on 30 November 2026 (21 GB free of 309 GB, shared with the
  other products). Database dumps and Docker images land there.
- No SMS vendor.
- No billing; `Tenant.plan` is a label.
- No uptime monitoring or alerting beyond the container health check; logs are
  `docker compose logs`, capped at 3 × 10 MB per container.
- The database has a single backup path (nightly dump to Spaces) and no point-in-time
  recovery.
- Production is in San Francisco (sfo3): about 300 ms round trip from Windhoek.
