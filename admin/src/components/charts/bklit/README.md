# Vendored Bklit UI chart sources

Source: the Bklit shadcn registry, `https://bklit.com/r/{name}.json` (repository `github.com/bklit/bklit-ui`),
item `bar-chart` and its registry dependencies. Licence: MIT, see `LICENSE`. The proprietary
Bklit Studio is not used. The registry is not versioned; these files were fetched on 2026-12-22.

Only the files reachable from `bar-chart`, `bar`, `grid`, `tooltip/chart-tooltip` are kept.

Changes from upstream:

- `eslint-disable` and `@ts-nocheck` headers; `"use client"` removed.
- `@/lib/utils` imports point at the local `utils.ts`.
- `bar-chart.tsx`: added a `valueDomain` prop, so a share axis ends at 100 and a count axis at a whole number.

- Large functions are split into sibling modules to pass the repository's code-health thresholds, so these
  files no longer map one to one onto upstream. Exports and props are unchanged. New modules are fully
  linted and type-checked.

Keep edits here minimal. Desk behaviour (gap marks, axis text, tooltips) lives one folder up.
