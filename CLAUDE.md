# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

LoanPilot is a multi-tenant SaaS for Namibian micro-lenders. Turborepo + pnpm workspaces. Three apps consume one shared domain package; the domain package holds all business logic, validation, and regulatory rules.

## Commands

All run from the repo root. Package manager is **pnpm 10** (Node >= 20).

```bash
pnpm install
pnpm db:up                  # start Postgres 16 (Docker, localhost:5544)
pnpm dev                    # all apps: api :4000, web :3000, dashboard :3001
pnpm build                  # turbo build (respects ^build dependency graph)
pnpm lint
pnpm typecheck
pnpm test
pnpm format                 # prettier --write
```

Scope a command to one workspace with `--filter`:

```bash
pnpm --filter @loan-pilot/api dev
pnpm --filter @loan-pilot/domain test
pnpm --filter @loan-pilot/mobile dev     # Expo; press i for the iOS simulator
```

Single test (Jest, only `api` and `domain` have tests; test files are `*.test.ts`):

```bash
pnpm --filter @loan-pilot/domain test -- affordability.test.ts
pnpm --filter @loan-pilot/api test -- applications.service.test.ts
pnpm --filter @loan-pilot/api test:e2e
```

Prisma (in `apps/api`):

```bash
pnpm --filter @loan-pilot/api prisma:generate
pnpm --filter @loan-pilot/api prisma:migrate     # migrate dev
pnpm --filter @loan-pilot/api db:seed            # seed users have password "password123"
pnpm --filter @loan-pilot/api prisma:studio
```

## Layout

- `packages/domain` (`@loan-pilot/domain`) — framework-free business logic. Only dependency is `zod`. Source of truth for enums, money math, loan pricing, affordability, and Zod schemas. Must build (`tsc`) before dependents; `pnpm dev` handles this via `^build`.
- `apps/api` (`@loan-pilot/api`) — NestJS 11 + Prisma 6 + Passport JWT. Global route prefix `/api`.
- `apps/web` (`@loan-pilot/web`) — Next.js 16. One deployment serves every lender's public site (landing + `/apply`) and the platform page, chosen by the request host; pages live under `src/app/sites/[host]`. Locally: `http://<slug>.localhost:3000` (e.g. `rfs`, `kala`, `namib`), and `http://localhost:3000` is the platform page.
- `apps/dashboard` (`@loan-pilot/dashboard`) — Next.js 16 portal on one host for everyone: lender console, platform console (enrol lenders) and the client portal. `/login?tenant=<slug>` is the lender-branded sign-in.
- `apps/mobile` (`@loan-pilot/mobile`) — Expo SDK 57 borrower app (Raccoons Finance), expo-router under `src/app`, styled with Uniwind (Tailwind v4 classes; tokens in `src/global.css` mirror the web's `globals.css`). Borrowers sign in by SMS code (`/api/auth/otp/*`). Read `apps/mobile/AGENTS.md` before touching Expo APIs; add native packages with `npx expo install`.
- `packages/typescript-config`, `packages/eslint-config` — shared configs, inherited by every workspace.
- `docs/CONTEXT.md`, `docs/IMPLEMENTATION.md` — product/regulatory context and build status/open work.
- `docs/adr/` — architecture decision records; add one when a decision would be expensive to rediscover. `docs/INFRASTRUCTURE.md` (hosts, containers, env, tenant subdomains, Google sign-in) and `docs/DATABASE.md` (tables, migration rules, backups). Keep them current when you change what they describe.
- `deploy/` — the production stack: `README.md` (runbook), `docker-compose.yml`, `nginx/` vhost snippets, `scripts/pg-backup.sh`. Deploys are CI-only; nothing is built on the server.

Dependencies flow inward: apps depend on `domain`; `domain` depends on nothing internal.

## Cross-cutting conventions (the non-obvious parts)

**Money is integer Namibian Dollar cents everywhere** — DB (`Int` columns), API payloads, and domain math. Convert at the edges with `toCents()` / `fromCents()` and display with `formatNad()` (all in `packages/domain/src/money.ts`). Never do float arithmetic on money.

**One Zod schema, two consumers.** Schemas in `packages/domain/src/schemas.ts` (e.g. `createApplicationSchema`, `loginSchema`) are used by Next.js forms (via `zodResolver`) AND by the NestJS `ZodValidationPipe` (`apps/api/src/common/zod-validation.pipe.ts`). Add or change validation there, not in app code.

**Multi-tenancy is mandatory.** Every tenant-scoped table carries `tenantId` and every service query must filter by it. Public routes resolve the tenant from the `x-tenant` header or `DEFAULT_TENANT_SLUG` (`apps/api/src/tenants/tenants.service.ts`); authenticated routes read `tenantId` from `@CurrentUser()`. Platform-operator users have `tenantId = null` and cross tenants only through `apps/api/src/platform`.

**A lender's site is chosen by host.** A tenant's own domain (`Tenant.customDomain`) wins, then `PLATFORM_ROOT_DOMAIN` is the platform page, then `<slug>.<root>` (`classifyHost` in `packages/domain/src/site.ts`, lookup in `apps/api/src/sites`). Never hard-code a lender's name, URL or contact details in `apps/web` outside its own template; everything comes from the `PublicSite` the API returns. Landing-page templates are a code catalogue (`SITE_TEMPLATES`); `rfs` is exclusive to Raccoons and `resolveSiteTemplate()` is the only way a stored value becomes a template. Browser calls from a tenant site must send `x-tenant`.

**Regulatory caps live in the domain, not the UI or API.** NAMFISA / Microlending Act rules are hard-coded in `packages/domain/src/loan-math.ts` (`quote()`: ≤30% finance charge, ≤5-month term, penalty caps) and `affordability.ts` (`assessAffordability()`: borrower keeps ≥50% of take-home income). Enforce product rules by going through these functions.

**Auth.** JWT (7-day) carrying a `SessionUser` (`packages/domain/src/auth.ts`), resolved from the database on every request. Sign-in is one flow for everyone (ADR 0012): a one-time code by email (or SMS) via `/api/auth/otp/*`, Google, or a staff password (`POST /api/auth/login`). `IdentityService` (`apps/api/src/auth/identity.service.ts`) decides from the verified email who the person is — staff, an existing client, or a new client of the lender whose page they used — so never add a role choice to the UI. Clients never have a password and are keyed per lender (`apps/api/src/common/borrower-identity.ts`; `User.email` stays null for them because it is unique platform-wide). Applying needs a client session (`POST /api/applications`); the form lives in the portal at `/apply`. Guard routes with `JwtAuthGuard` + `@Roles(...)` / `RolesGuard` or `PermissionsGuard`; read the user with `@CurrentUser()`. The dashboard stores the token in `localStorage` (`lp_token`) via `AuthProvider`.

**String enums** in `packages/domain/src/enums.ts` mirror the Prisma enum values exactly, so a value flows unchanged from HTTP → Zod → DB. Keep them in sync.

## Code style (enforced by shared ESLint config)

- `const` only — `let` and `var` are flagged.
- No `as` casts except `as const`; avoid `any`.
- Strict TypeScript (`noUncheckedIndexedAccess`, `noImplicitOverride`).
- shadcn/ui components under `src/components/ui/**` are generated and excluded from lint — don't hand-edit them to satisfy the linter.
