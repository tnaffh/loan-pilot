# 0011. Dashboard charts: one job per chart, a validated palette, no dual axes

**Status:** Accepted (November 2026)

## Context

The lender overview had grown to nine stat cards, a three-series stacked area chart, a donut
and an expense bar chart, most of them repeating figures available elsewhere. Staff reported
it as cluttered. The questions an overview should answer are few: how big is the book, how
much of it is late, is money coming in, and what needs doing today.

## Decision

- **Four headline figures**, each with one line of context and a link to where it is acted
  on. Everything else is a chart, a list or lives on its own page (Finance, Reports).
- **Each chart has one job**, and the form follows the job:
  - Cash flow is a comparison over time of two measures in the same unit: grouped bars,
    collected beside paid out, on one N$ axis. Expenses and the net are in the tooltip. Months
    with no activity are drawn as zero so the time axis is continuous.
  - Arrears ageing and loans by status are parts of a whole with few parts: one segmented bar
    with every part listed underneath with its figure. No donuts.
  - Instalments falling due are a single series by week: plain bars.
- **Never two y-scales on one chart.**
- **Colour** is assigned by role. The two cash-flow series use a pair checked with the
  palette validator for colour-blind separation on light and dark surfaces (`#257de0` /
  `#f47230`, dark `#338ced` / `#e76624`). Ageing uses an ordered scale from green through
  amber to dark red because it is ordered severity. Status colours (green, amber, red, grey)
  are reserved for state and are never reused as "series 3". No figure relies on colour
  alone: every segment has a label and a number beside it.
- Values and labels are written in text colours, never in the series colour.
- Sensitive financials (cash flow, cash position) need `finance:read`; the operational charts
  need `reports:read`. A user with neither still gets the headline figures and the worklists.

The operational figures come from `GET /api/stats/portfolio` (ageing bands and the next eight
weeks of due instalments); cash flow and the status mix from `GET /api/stats/series`.

## Consequences

- The overview is shorter and each element can be read without a legend.
- Arrears are computed one way everywhere on the page: money owing and a due date in the
  past, whatever status is stored on the loan. The headline, the ageing bands and the
  "overdue" worklist therefore agree.
- Adding a chart means stating its job first. A new categorical series beyond the validated
  pair has to be validated, not picked by eye.
