# 0001. One monorepo; business rules in a framework-free domain package

**Status:** Accepted (June 2026)

## Context

LoanPilot has an API, two web apps and a mobile app. All of them price loans, check
affordability, validate the same application form and speak the same enums. Lending rules
are regulated (NAMFISA, the Microlending Act), so two apps disagreeing about a cap is a
compliance defect, not a cosmetic one.

## Decision

A Turborepo + pnpm monorepo. `packages/domain` (`@loan-pilot/domain`) holds every business
rule, enum, money helper and Zod schema, and depends on nothing but `zod`. Apps depend on
the domain; the domain depends on no app and no framework.

- A Zod schema is written once and used by web forms (`zodResolver`), the mobile app and the
  API's `ZodValidationPipe`.
- Regulatory caps live in domain functions (`quote()`, `assessAffordability()`); apps enforce
  a rule by calling the function, never by re-stating it.
- String enums in the domain mirror the Prisma enum values exactly, so a value passes from
  HTTP through validation to the database unchanged.

## Consequences

- A rule changes in one place and every surface follows.
- The domain must be built (`tsc`) before its dependents; `pnpm dev` and `pnpm build` handle
  this through Turbo's `^build`. After editing the domain by hand, rebuild it.
- The domain cannot reach the database or the network. Rules that need data take it as
  arguments, which also keeps them unit-testable.
- Domain enums and Prisma enums are kept in sync by hand; a mismatch fails typecheck in the
  API mapping code rather than at runtime.
