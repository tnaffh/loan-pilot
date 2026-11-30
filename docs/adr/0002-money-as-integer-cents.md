# 0002. Money is integer Namibian Dollar cents everywhere

**Status:** Accepted (June 2026)

## Context

Loan pricing multiplies amounts by rates, splits totals into instalments and reconciles
payments against a schedule. Binary floating point cannot represent most decimal amounts, and
a one-cent drift between a schedule and a statement is visible to a borrower and a regulator.

## Decision

Every monetary value is an integer number of N$ cents: `Int` columns in Postgres, numbers in
API payloads, and all domain arithmetic. Conversion happens only at the edges, with
`toCents()` / `fromCents()`, and display goes through `formatNad()`
(`packages/domain/src/money.ts`). Splitting a total uses `splitInstalments()`, which puts the
remainder on specific instalments so the parts always sum to the whole. Rates stay fractions
(`0.3` for 30%).

## Consequences

- Sums, balances and statements reconcile exactly.
- Forms that collect major units (a loan amount typed as `5000`) must convert before sending;
  several schemas document that they accept major units and convert server-side.
- `Int` is 32-bit in Postgres: the ceiling is about N$21.4 million per value. That is far above
  any single micro-loan but worth remembering for aggregates stored in a column.
- Never do float arithmetic on money, including in charts: divide by 100 only to draw.
