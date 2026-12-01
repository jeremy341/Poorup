# Admin Desk redesign: Orchard reference spec

Research only. No application code was changed. This file is the brief for the build step.

- Target: Hack Club Orchard, `https://github.com/hackclub/orchard`, commit `976f903e56cb4793b2dca0579258c6151cda2f24` (2026-11-23). Paths below are relative to that repo.
- Public sites read: `https://orchard.hackclub.com` (marketing, `apps/landing`) and `https://docs.orchard.hackclub.com` (docs, `apps/docs`).
- Orchard's real dashboard (`apps/frontend`) needs a login. No login was attempted. Its design rules and tokens were read from source (`apps/frontend/DESIGN.md`, `src/lib/design/*`, `src/lib/components/ui/*`). Its live catalogue `/dev/ui` only runs in a local dev server, so it was not seen. Everything about the dashboard UI therefore comes from source, not from screenshots. The docs site is the closest public view of the same kit (it imports the dashboard's `tokens.css`).
- Page content was fetched with Playwright against the live URLs plus the cloned source, not with a separate web-fetch agent. The docs sidebar below is taken from `apps/docs/astro.config.mjs` and cross-checked against the rendered sidebar links.

## 0. Findings the build agents must read first

1. **Licence.** Orchard is AGPL-3.0-only. Poorup is MIT. Copying Orchard's CSS or components into the admin is not allowed unless the owner relicenses the admin to AGPL. Match the look with original code. See section 7.
2. **Two palettes exist.** The dashboard default is a warm neutral with a Hack Club red accent (`scales.css`). The docs site uses a plain grey neutral with a blue accent (`apps/docs/src/styles/palette.css`). The marketing site is red only. Section 2 gives both. Recommended default for the admin: grey neutral plus blue accent, because Orchard's own rule is "red only means broken" and an admin is mostly status. The red dashboard palette is a one-block swap.
3. **Orchard's stack is Svelte 5 / SvelteKit, not React.** Keep React. The admin already uses Tailwind 4 and Vite 8, the same majors Orchard uses. Section 1.
4. **Fonts must be self-hosted.** The game server sends CSP `font-src 'self'` (`server/securityHeaders.js:28`). Plus Jakarta Sans and JetBrains Mono (both SIL OFL) have to be added as `.woff2` files under `public/assets/fonts/` with their OFL text, like the existing IBM Plex Mono and Jersey 15 files. Get them from the upstream font projects, not from Orchard's repo.
5. **Current admin spacing is too tight.** `.page-stack{gap:10px}`, `.section-block{gap:8px}`, `.panel-body{padding:10px 12px;gap:8px}`, `.two-column{gap:10px}` (`admin/src/styles/index.css:229,236,254,245`). Orchard uses 24px between stacked blocks and 16px card padding. Section 5.
6. **Faint text fails contrast.** Orchard's `--text-faint` (neutral-8) is 3.92:1 on the light surface and 4.17:1 on the dark surface (computed). Use it only for non-essential labels, or use the adjusted values in section 2.
7. **One conflict with a recent admin commit.** Commit `bb7f53f3` outlined destructive buttons in the danger colour. Orchard says delete is a tinted `danger` button, "never a red-bordered box" (`DESIGN.md:156`). Follow Orchard.

Screenshots (not committed, `qa-artifacts/` is gitignored): `C:\Users\jerem\.t3\worktrees\Poorup\t3-32fa526d-81a6eb82df34f8ef\qa-artifacts\orchard-reference\`. Full list in section 8.

## 1. Tech stack

### 1.1 Orchard stack (verified from package.json files)

| Layer | Orchard | Source |
| --- | --- | --- |
| Monorepo | pnpm 11.11.0 workspaces (`apps/*`, `packages/*`, `grafts/*`) | `package.json`, `pnpm-workspace.yaml` |
| Dashboard framework | SvelteKit `^2.70.4`, Svelte `^5.57.0`, `@sveltejs/adapter-node` `^5.5.8`, TypeScript `^5.9.3` | `apps/frontend/package.json` |
| Bundler | Vite `^8.3.4` (`@sveltejs/vite-plugin-svelte` `^7.3.1`) | `apps/frontend/package.json` |
| Styling | Tailwind CSS `^4.1.16` with `@tailwindcss/vite` `^4.3.3`; CSS custom properties for every token; Svelte scoped `<style>` blocks per component; no CSS-in-JS | `apps/frontend/package.json`, `src/app.css`, `src/lib/design/tokens.css` |
| Component library | Custom kit, no shadcn/Radix/MUI. Primitives in `src/lib/components/ui` (~120 files), recipes in `src/lib/components/patterns`. Headless helper `melt` `^0.42.0` | `apps/frontend/package.json`, `DESIGN.md:3` |
| Icons | `lucide-svelte` `^0.510.0` (also `@jis3r/icons` `^2.7.0` for animated icons) | `apps/frontend/package.json` |
| Fonts | Plus Jakarta Sans variable (UI), JetBrains Mono (code), Space Mono (docs and landing code); self-hosted woff2, `font-display: swap`. All SIL OFL (`static/fonts/*/OFL.txt`) | `src/app.css:8-60`, `apps/docs/src/styles/orchard.css:1-14` |
| Motion | `motion` `^12.38.0`, plus a named spring table in CSS (`src/lib/design/springs.css`, `springs.ts`) | `apps/frontend/package.json`, `DESIGN.md:521` |
| Charts | `chart.js` `^4.5.1` and `svelte5-chartjs` `^1.0.0`, wrapped in custom `TimeChart`, `Sparkline`, `MetricPanel` | `apps/frontend/package.json`, `ui/TimeChart.svelte` |
| Data fetching | `@tanstack/svelte-query` `^6.1.28` | `apps/frontend/package.json` |
| Number display | `@number-flow/svelte` `^0.3.9` (rolling digits) | `apps/frontend/package.json` |
| Other | `posthog-js`, `pixi.js` (shaders, aura art), `three` (landing), `@simplewebauthn/browser` | `apps/frontend/package.json`, `apps/landing/package.json` |
| Docs site | Astro `~7.4.12` + Starlight `^0.43.1`, `starlight-openapi`, mermaid, sharp; custom overrides for Header, Sidebar, PageSidebar, ThemeSelect | `apps/docs/package.json`, `astro.config.mjs` |
| Marketing site | SvelteKit + Svelte 5 + Tailwind 4 + `motion` + `three` | `apps/landing/package.json` |
| Backend (context) | NestJS, Prisma, Postgres, Go services | `AGENTS.md` |
| Lint and format | `oxlint` `^1.83.0`, `oxfmt` `^0.68.0`; no eslint or prettier. `node apps/frontend/scripts/check-design.mjs` is a design guardrail (baseline in `design-baseline.json`) | `package.json`, `AGENTS.md` |
| Tests | `tsx --test` for unit tests, `@playwright/test` `^1.63.0` for e2e | `apps/frontend/package.json` |
| Theme | Light and dark via `:root.dark`. A runtime theme engine (`src/lib/theme/`) derives the scales from user choices | `DESIGN.md:602` |

### 1.2 Current admin stack (`admin/package.json`)

React 19.3.0, react-router 8.5.1, Vite 8.3.6, Tailwind 4.3.5 (`@tailwindcss/vite`), TypeScript 5.9.3, `@phosphor-icons/react` 2.1.10, `motion` ^14.14.0, `d3-scale` and `d3-shape` for charts, Vitest 5.1.0 with Testing Library, ESLint 9 with jsx-a11y. Served by the game server under `/admin/` (`admin/vite.config.ts`). `admin/components.json` still points at shadcn "new-york" with a `@bklit` registry, but `admin/src/components/ui` is hand-written.

### 1.3 Decision

**Keep React + Vite + TypeScript + Tailwind 4. Do not adopt Orchard's Svelte stack.**

Reasons:
- Tailwind 4 and Vite 8 already match Orchard. The look comes from tokens, type, spacing and component recipes, not from the framework.
- Moving to Svelte means rewriting 9 pages, the shell and the whole test suite (React Testing Library and Vitest) for no visual gain. The admin is served as static files by the game server and shares no code with the game, so the rewrite would not be isolated from risk either.
- Orchard's Svelte components cannot be copied anyway (AGPL, section 7), so a Svelte port would still be a rewrite.

Adopt from Orchard's stack:
- Token architecture: CSS custom properties in `admin/src/styles/tokens.css`, exposed to Tailwind with `@theme inline` (same pattern as `tokens.css:416-440`). Hand-written component CSS reads tokens only.
- Fonts: Plus Jakarta Sans variable (weights 450, 550, 650) for UI and JetBrains Mono for IDs, numbers in code context, timestamps. Self-hosted woff2 plus OFL text in `public/assets/fonts/`.
- Icons: replace `@phosphor-icons/react` with `lucide-react` (same set as Orchard's `lucide-svelte`). Only 24 distinct Phosphor icons are used across 5 import sites (list in section 6), so the swap is small. Pin an exact version when adding it; its current version was not checked here.
- Keep `motion` for the few transitions that need it; everything else is CSS transitions on transform and opacity.
- Keep d3 for charts. Orchard's chart rules (section 4.9) apply to the existing sparkline and MiniBars. Chart.js is not needed.
- Keep ESLint and Vitest. Switching to oxlint/oxfmt is not part of this redesign.

## 2. Design tokens

Notation: values are Orchard's observed values. Source files are in `apps/frontend/src/lib/design/` unless stated. "Docs" means `apps/docs/src/styles/palette.css` (light lines 1-83, dark lines 85-167). Names in the first column are the proposed admin names; do not reuse Orchard's variable names or file layout (section 7).

### 2.1 Colour, recommended default (grey neutral + blue accent, from the docs palette)

Role mapping follows `tokens.css:8-64`: app = `neutral-app`, surface and sheet = `neutral-surface`, raised = `neutral-raised`, sunken = `neutral-1`, hover = `neutral-2`, active = `neutral-3`, text = `neutral-10`, muted = `neutral-9`, faint = `neutral-8`, border = `neutral-border`, border-strong = `neutral-5` (dark: `neutral-4`, `tokens.css:349`).

| Admin token | Light | Dark | Orchard origin |
| --- | --- | --- | --- |
| `--desk-bg-app` (frame behind cards) | `#f5f5f5` | `#0a0a0a` | `neutral-app`, docs palette.css:12 / :96 |
| `--desk-bg-surface` (cards, sheets) | `#fefefe` | `#1a1a1a` | `neutral-surface` :13 / :97 |
| `--desk-bg-raised` (menus, dialogs, active nav) | `#ffffff` | `#222222` | `neutral-raised` :14 / :98 |
| `--desk-bg-sunken` | `#f2f2f2` | `#212121` | `neutral-1` :2 / :86 |
| `--desk-bg-hover` | `#ececec` | `#272727` | `neutral-2` |
| `--desk-bg-active` (pressed, selected, neutral badge) | `#e5e5e5` | `#2e2e2e` | `neutral-3` |
| `--desk-chrome` (sidebar panel) | `#fefefe` at 84% | `#171717` at 100% | `neutral-chrome`, `neutral-chrome-mix` :16-17 / :100-101 |
| `--desk-text` | `#1f1f1f` | `#ededed` | `neutral-10` |
| `--desk-text-muted` | `#535253` | `#9b9a9a` | `neutral-9` |
| `--desk-text-faint` (observed) | `#808080` | `#7c7c7c` | `neutral-8` |
| `--desk-text-faint` (admin, passes 4.5:1 on app bg) | `#6e6e6e` | `#8c8c8c` | adjusted, see below |
| `--desk-border` | `#e3e3e3` | `#242424` | `neutral-border` |
| `--desk-border-strong` | `#d1d1d1` | `#333333` | `neutral-5` light, `neutral-4` dark |
| `--desk-accent` (solid fill, focus) | `#5173c5` | `#5173c5` | `accent-7` / `accent-solid` |
| `--desk-accent-hover` | `#4565b6` | `#4565b6` | `accent-solid-hover` |
| `--desk-accent-text` (links, active icon) | `#395cb8` | `#b1bed9` | `accent-9` |
| `--desk-accent-soft` | `#eef0f5` | `#172137` | `accent-2` |
| `--desk-on-accent` | `#ffffff` | `#ffffff` | `accent-contrast` |
| success text / bg / border / solid | `#237542` / `#def8e3` / `#93f4af` / `#0c8845` | `#74d791` / `#18251b` / `#253f2c` / `#118846` | `green-9/-2/-4`, `green-solid` |
| warning text / bg / border / solid | `#815b1e` / `#f8efe2` / `#f4d6ad` / `#a16c00` | `#e7b36a` / `#282016` / `#433522` / `#a16c00` | `amber-9/-2/-4`, `amber-solid` |
| error text / bg / border / solid | `#b1282b` / `#f8edec` / `#f4d1ce` / `#e42933` | `#eaaca6` / `#331917` / `#582724` / `#dd363a` | `red-9/-2/-4`, `red-solid` |
| info text / bg / border / solid | `#1f63b1` / `#ebf1f8` / `#cbddf3` / `#1476dd` | `#a1c0e9` / `#162232` / `#223956` / `#2576d4` | `blue-9/-2/-4`, `blue-solid` |
| neutral status text / bg / border | `#535253` / `#f2f2f2` / `#dedede` | `#9b9a9a` / `#212121` / `#333333` | `status-neutral*`, `tokens.css:40,61-62` |
| `--desk-on-solid` | `#ffffff` | `#ffffff` | `--on-solid`, tokens.css:129 |
| Scrim | `rgb(0 0 0 / 0.28)` | `rgb(0 0 0 / 0.5)` | `app.css:697-705` (`.ui-modal::backdrop`, dark override) |

Note: `DESIGN.md:401-403` says dark `--border-default` is `neutral-2`, but `tokens.css` leaves it at `neutral-border` (only `--border-strong` is overridden at `:349`). This spec uses the code values.

Status scales are identical in the dashboard palette and the docs palette (`scales.css:31-82` equals `palette.css:31-82`). The `*-solid` fills are for tiles and toasts that carry a white glyph. Status text tokens are for text, dots and thin meters only (`DESIGN.md:401-412`, "Dark mode is for working at night").

Contrast computed for this spec (WCAG ratio): text on surface 16.3 light / 14.9 dark; muted on surface 7.7 / 6.2; observed faint on surface 3.9 / 4.2 (fails AA body text); white on `accent-solid` 4.56; status text on its tint bg 5.0-5.7 light, 8.4-9.0 dark. The admin faint values above give 4.68 on light app bg (4.05 on `bg-active`) and 5.18 on dark surface (4.04 on `bg-active`). Do not put faint text on `bg-active`. Re-check everything with the existing a11y tests at build.

### 2.2 Colour, optional brand palette (warm neutral + Hack Club red), dashboard default

From `scales.css` (light :1-30, dark :85-114) and `tokens.css`. Use by replacing only the neutral and accent rows of 2.1.

| Role | Light | Dark |
| --- | --- | --- |
| app / surface / raised | `#f7eeee` / `#fffafa` / `#fffbfb` | `#180c0d` / `#1c1111` / `#241919` |
| sunken (`neutral-1`) / hover / active | `#f7eded` / `#f2e6e6` / `#eddfdf` | `#231819` / `#2a1d1e` / `#322425` |
| text / muted / faint | `#221e1e` / `#594f50` / `#877c7c` | `#f2ecec` / `#a19594` / `#837475` |
| border / border-strong | `#eddedd` / `#d8cbcb` | `#2f2222` / `#37292a` (strong uses `neutral-4` in dark) |
| accent solid / hover / text / soft | `#df3047` / `#cf193a` / `#ad2c3a` / `#f8eded` | `#da394a` / `#ca273d` / `#e8acab` / `#321a1a` |

White on `#df3047` is 4.51:1. If this palette is chosen, error red (`#e42933`) and accent red (`#df3047`) are nearly the same hue. Orchard accepts that; the admin should then keep status shown by icon plus word, never colour alone.

### 2.3 Typography

| Token | Value | Source |
| --- | --- | --- |
| UI font | `'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif` | `src/app.css:128` (`@theme --font-sans`) |
| Mono font | `'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, monospace` | `src/app.css:129` |
| Body base | 14px, weight 450, line-height 1.5 on `body`; `font-feature-settings: 'cv02','cv03','cv04','cv11'`; antialiased | `src/app.css:301-312` |
| Weights | regular 450, medium 550, semibold 650 (display 800 is for the sign-in brand headline only) | `tokens.css:106-109`, `:404` |
| Text tones | `fg`, `muted`, `faint` only | `DESIGN.md:14` |
| display | 32px / 38px, 650, tracking -0.022em | `tokens.css:222,233,375-379` |
| title-1 | 24px / 30px, 650, -0.018em | `tokens.css:380-383` |
| title-2 | 20px / 26px, 650, -0.014em | `tokens.css:384-387` |
| title-3 | 17px / 22px, 650, -0.01em | `tokens.css:388-391` |
| headline | 15px / 20px, 650 | `tokens.css:392-394` |
| body | 14px / 20px, tracking -0.006em | `tokens.css:227,235,395-396` |
| callout (and footnote) | 13px / 18px | `tokens.css:228,237,397-398` |
| caption | 12px / 16px | `tokens.css:230,241,399-400` |
| micro | 11px / 14px | `tokens.css:231,242,401-402` |
| Numbers | `font-variant-numeric: tabular-nums` everywhere values change | `DESIGN.md:99`, `ui/Metric.svelte:63` |
| Truncation | `overflow-x: clip; text-overflow: ellipsis; white-space: nowrap`, never `overflow: hidden` | `DESIGN.md:489-492` |

Used as: page title = display, 650 (`ui/Page.svelte:150-157`); page description = headline size 15px muted, max-width 65ch (`:158-165`); card title = headline 650 (`ui/SectionCard.svelte:109-115`); metric value = title-2 650 tabular (`ui/Metric.svelte:57-64`); metric label = callout muted (`:47-56`); table body = body 14px; sidebar section label = caption 650 faint (`patterns/Sidebar.svelte:630`).

The docs site reuses the same tokens for chrome (`apps/docs/src/styles/orchard.css`) with a `42rem` article column (`:66`); article prose size was not measured. The admin follows the dashboard kit, not the docs article type.

### 2.4 Spacing, radius, border, shadow, focus, motion

| Token | Value | Source |
| --- | --- | --- |
| Space scale (4px grid) | `0.25rem` 4, `0.5rem` 8, `0.75rem` 12, `1rem` 16, `1.25rem` 20 (legacy), `1.5rem` 24, `2rem` 32, `2.5rem` 40, `3rem` 48, `4rem` 64. Rule says Tailwind `0.5 1 2 3 4 6 8 12 16` only (2, 4, 8, 12, 16, 24, 32, 48, 64 px) | `tokens.css:203-212`, `DESIGN.md:11` |
| Radius control | 10px (buttons, inputs, nav items) | `tokens.css:89` |
| Radius card | 14px (cards, tables, alerts) | `tokens.css:90` |
| Radius panel | 18px (sidebar panel, large containers) | `tokens.css:91` |
| Radius widget | 22px (dashboard cards) | `tokens.css:92` |
| Radius sheet | 28px (modal, sheet) | `tokens.css:93` |
| Radius small | 6px badges and kbd; 8px inner tiles; sm buttons 9px, lg buttons 12px | `ui/Badge.svelte:25`, `ui/Button.svelte:121,129` |
| Radius floor | 4px | `tokens.css:102` |
| Concentric rule | inner radius = outer radius minus the gap between them | `DESIGN.md:281` |
| Corner shape | `superellipse(1.4)` with scale 1.25 when `corner-shape` is supported (Chromium); otherwise round, scale 1 | `tokens.css:104-105,534-538` |
| Borders | hairlines only: 0.5-1px ring in `--border-default`, drawn once. No hard grey boxes | `DESIGN.md:92` |
| Shadow raised (cards) | light `0 0 0 1px var(--border) , 0 1px 2px rgb(0 0 0 / 0.04)`; dark `0 0 0 1px var(--border), 0 1px 2px rgb(0 0 0 / 0.3)` | `tokens.css:70,352` |
| Shadow floating (menus, popovers) | light `0 0 0 1px <edge>, 0 4px 12px rgb(0 0 0 / .06), 0 12px 32px rgb(0 0 0 / .08)`; dark `... / .3, ... / .4` | `tokens.css:82-84,356-357` |
| Shadow overlay (dialogs) | light `0 0 0 1px <edge>, 0 12px 24px rgb(0 0 0 / .1), 0 32px 64px rgb(0 0 0 / .14)`; dark `... / .4, ... / .5` | `tokens.css:85-87,358-359` |
| Edge colour for rings | `color-mix(in oklab, var(--text) 10%, transparent)` | `tokens.css:68` |
| Raised control highlight | faint top inner highlight `inset 0 1px 0 rgb(255 255 255 / 0.12)` plus small drop shadow | `DESIGN.md:94` |
| Dark mode | no near-white surfaces in chrome; active nav is `neutral-3` with default text and accent icon; no gradient rims | `DESIGN.md:401-412`, `tokens.css:341-350` |
| Focus ring (global) | `outline: 2px solid var(--accent); outline-offset: 2px; border-radius: inherit`; inside anything that scrolls or clips use `outline-offset: -2px` | `tokens.css:31-34`, `app.css:336-340`, `DESIGN.md:368-370` |
| Focus ring (input) | `inset 0 0 0 1px accent` plus `0 0 0 3.5px accent at 22%` | `ui/Input.svelte:156-161` |
| Focus tint token | `color-mix(in oklab, accent 24%, transparent)` | `tokens.css:31` |
| Transition basics | `--dur-fast 140ms`, `--dur-base 220ms`, `--ease-out cubic-bezier(0.32, 0.72, 0, 1)`; fades 90ms in, 110ms out, 260ms long; curves out `cubic-bezier(0.22, 1, 0.36, 1)`, in `cubic-bezier(0.4, 0, 1, 1)` | `tokens.css:260-262`, `springs.css:3-8` |
| Press | `scale(0.96)` controls, 0.98 rows, 0.99 cards | `DESIGN.md:584`, `ui/Button.svelte:111`, `ui/NavItem.svelte` `.item:active` |
| Spring durations (CSS `linear()` curves) | press 242ms, snap 367ms, pop 375ms, settle 325ms, glide 358ms, morph 475ms | `springs.css:35,87,157,220,283,410` |
| Motion rules | only transform and opacity animate; motion happens when the user caused a spatial change, never for live data; every entrance has an exit; first render is still; shadows never transition (fade a pre-rendered layer) | `DESIGN.md:514-519,561-570` |
| z-index | base 0, sticky 10, nav 40, dropdown 600, modal 800, toast 900, tooltip 1000 | `tokens.css:111-117` |
| Page widths | narrow 44rem, default 64rem, wide 84rem (frame adds 4rem padding) | `tokens.css:172-174`, `ui/Page.svelte:89-106` |
| Dashboard column split | `minmax(0, 1.618fr) minmax(21rem, 1fr)` with a 20px gutter | `DESIGN.md:202` |
| Skeleton colours | base `color-mix(in srgb, ink 9%, transparent)`, sheen 4%; shimmer 2.2s; fades in after 160ms | `tokens.css:198-199`, `ui/Skeleton.svelte` |

Admin simplification: use plain CSS `cubic-bezier` transitions of 140-220ms. Orchard's `linear()` spring tables are optional and need `springs.css`, which must not be copied. Respect `prefers-reduced-motion`.

## 3. Orchard docs site: page list and structure

Docs sidebar (verbatim from `apps/docs/astro.config.mjs`, sections = top-level groups, `[collapsed]` = collapsed by default), plus the auto-generated API reference group:

- **Get started:** Overview, What is Orchard, Features, Install, First deploy, Concepts, Known limitations, FAQ, Directory.
- **Apps:** Deploy [collapsed] (From GitHub; From GitLab, Gitea and others; From an image; From your terminal; Compose stacks; Templates; Game servers; Builds; score.yaml), Configure (Variables and environments; Connect to a database or app; Scaling and resources; Resource suggestions; Volumes), Networking (Ports and internal addresses; Domains and HTTPS; Protect an app; Tailscale), Releases (Update strategies; Rollbacks; Update with a webhook), Jobs (Jobs and pipelines), Monitoring (Monitor an app; Logs and shell; Metrics and problems; Alert rules; Notifications; Status pages; App security).
- **Databases:** Create and connect (Create a database; Database users; Connection pooler), Backups and availability (Backups and restore; Protect a database; High availability; Read replicas), Maintain (Upgrade Postgres; Postgres parameters; Extensions; Grow storage; Monitor a database).
- **Greenhouse:** Start (Overview; Get started; Machines), Work in a session (The workspace; Open in your editor; Setup and run scripts; Previews and ports), Ship and collaborate (Pull requests and checks; Attach an Orchard project; Sharing and multiplayer; GitHub, Linear and Slack; Automating Greenhouse), Help (Troubleshooting).
- **Grafts:** Use grafts (Overview; Install grafts; Upgrades and rollback; Announcements; The Grove; Troubleshooting), Build a graft (Quickstart; graft.json; Server code and doors; UI islands and slots; Database; Publishing), Graft reference (Graft API versions; Graft UI slots).
- **CLI:** Overview, Command reference, Terminal dashboard, Terraform and OpenTofu.
- **Agents and MCP:** Agent setup, MCP, MCP tools, Code mode, Docs for agents.
- **Account and teams:** Your account (Profile; Sign-in and sessions; API tokens; SSH identities; Preferences; Shortcuts and search), Organizations (Organizations and roles; Manage a project; Quotas; Usage), Sign-in and compliance (SSO; SCIM provisioning; Audit logs).
- **Self-hosting:** Set up (Finish setup; Add S3 storage; Resource limits; Small servers; Wildcard certificates; Going to production; Compatibility), Settings (Where settings live; Environment variables; Instance admin; Host commands), People (Manage users; Manage organizations; Map groups and bridge LDAP), Cluster (Architecture; Nodes and pools; Upgrades; Free disk space; Scale the control plane; Size older workloads; Run Greenhouse), Security (Security and isolation; Cluster settings to review; Bot protection; Rate limits and client addresses; Image scanning; Check isolation), Data and logs (Back up and restore; Database dumps; Logs and request data; Usage reports; Outbound connections), Help (Troubleshooting; Licenses).
- **API:** API reference (generated by `starlight-openapi`, collapsed).

There is **no public docs page for design, components or theme** ("not found"). The design system is documented only in the repo at `apps/frontend/DESIGN.md` and `apps/frontend/AGENTS.md`. Docs pages that describe the dashboard UI: `operate/instance-admin` (superadmin area: Overview checklist, Configuration, Networking, Limits, Nodes, Usage, Grafts) and `teams/audit-logs` (admin-relevant, same shell). Docs `account/preferences` covers theme settings; it was not read.

Marketing site routes (from live links): `/`, `/templates`, `/extensions`, `/self-hosted-paas`, `/compare`, `/credits`.

## 4. Orchard UI patterns

All values are from `apps/frontend/src/lib/components/` unless stated.

### 4.1 App shell (`patterns/AppFrame.svelte:63-104`)

- Full-height grid: `grid-template-columns: 16rem minmax(0, 1fr)`, `gap: 0.75rem`, `padding: 0.625rem`, `height: 100dvh`, `overflow: hidden`. Collapsed rail: `3.25rem` first column.
- The frame background is `--bg-app` (a tinted ground). The sidebar is a floating rounded panel on it, not a full-bleed column. The content area scrolls on its own (`overflow-y: auto`, negative margin so its scrollbar sits at the window edge).
- Below 900px the sidebar is hidden and a mobile top bar takes over (`MobileTopBar.svelte`).
- There is no global desktop top bar in the dashboard. The page header carries title and actions.
- Docs shell (public, seen in screenshots): sidebar `17.25rem` wide, inset `0.625rem` from the window edge with panel radius and `--shadow-raised` from 50rem up (`apps/docs/src/styles/orchard.css:177-206`); header bar `3.5rem` high, search field 11rem x 2rem, GitHub icon, theme toggle, primary "Install" button; article column `42rem`; right "On this page" rail `16rem` from 72rem up, collapsing into an "On this page" bar above that (seen at 944px).

### 4.2 Sidebar (`patterns/Sidebar.svelte:410-700`)

- Panel: `padding: 0.5rem`, `gap: 0.625rem` between org header, scroller, footer; radius `panel` 18px; background `--material-chrome-bg` (`neutral-chrome` at 84% light, 86% dark); shadow `inset 0 0 0 0.5px <edge>, 0 1px 2px rgb(ink 5%), 0 16px 40px -16px rgb(ink 20%)` (`:473-488`).
- Org/brand row: `min-height: 2.75rem`, 32px avatar tile (radius 8px, accent fill), name 14px 650, plan caption 12px faint.
- Scroll area: column, `gap: 0.25rem` between items, no scrollbar.
- Section label: `padding: 0.875rem 0.5rem 0.25rem`, caption 12px, 650, faint (`.section`). Sections are visual groups, not collapsible, in the dashboard. The docs sidebar uses a `1.25rem` gap between groups and `0.125rem` between items (`apps/docs/src/overrides/Sidebar.astro` `.o-side-nav`, `components/SidebarGroup.astro` `.list`).
- Nav item (`ui/NavItem.svelte:66-130`; active state at `:102`): height `2.25rem` (36px), `padding: 0 0.5rem 0 0.375rem`, `gap: 0.625rem`, radius = panel radius minus `0.5rem` (10px, concentric), 14px, weight 550, tracking -0.006em, colour text. Icon sits in a 24x24 tile, muted. Hover: `ink 6%` tint. Active: surface-coloured pill with `0 1px 3px ink 8%` shadow in light; `neutral-3` pill with inset 0.5px border in dark; text stays default colour; icon becomes accent (`--accent-9`). Pressed: `scale(0.98)`. Count chip: 20px high, 12px 650 tabular, `ink 8%` bg; a danger count uses `red-solid` with white text. Focus ring inside the item (`outline-offset: -2px`).
- Row spacing rule: at least `0.25rem` between rows so hover and selected highlights never touch (`DESIGN.md:287`).
- Footer: user row 40px, avatar 24px, name in mono 13px; fold button 36px.
- Docs-style item (alternative, `SidebarGroup.astro:96-130`): `min-height: 2rem`, `padding: 0.25rem 0.625rem`, text muted 14px weight 450; hover `ink 6%` + default text; current = `--bg-raised` + weight 550 + `--shadow-raised`; nested list indent `1.25rem`; caret rotates 90deg.
- Docs sidebar top: a "Filter sidebar" input (32px, radius control, `ink 8%` fill) with a `/` kbd hint.

### 4.3 Page header (`ui/Page.svelte:64-219`)

- Frame: `padding: 2rem 2rem 4rem`, centred, max-width = page width + 4rem. At 640px or less: `1.5rem 1rem 3rem`, header stacks.
- Header row: flex, `justify-content: space-between`, `gap: 1rem`, `margin-bottom: 1.5rem`. Heading block is a column with `gap: 0.25rem`: eyebrow (callout 13px muted, used for breadcrumbs), title (display 32px 650, tracking -0.024em), description (15px muted, max 65ch, `text-wrap: pretty`), meta row (`gap: 0.5rem 0.75rem`, `margin-top: 0.5rem`, holds `StatusBadge` then facts). Actions: flex, `gap: 0.5rem`, right aligned. One primary action per page; secondary actions in a `...` menu.
- Body: main column is a vertical flex with `gap: 1.5rem`. With an aside: `grid-template-columns: minmax(0, 1fr) 18rem`, `gap: 2rem`, aside is sticky at `top: 2rem` with `gap: 1.5rem`; collapses to one column at 1024px.

### 4.4 Cards and panels

- `Card` (`ui/Card.svelte:31-76`): radius `--section-r` or card 14px, `--bg-surface`, `--shadow-raised`; padding none/12/16/24px; interactive cards fade a pre-rendered floating shadow on hover and press at 0.99.
- `SectionCard` (`ui/SectionCard.svelte:45-190`): same surface; header `padding: 1rem 1rem 0`; title headline 15px 650; description callout muted, `gap: 0.5rem` below title; body `padding: 0.75rem 1rem 1rem` (title gap 12px, pad 16px); header action slot is a 28px control; empty body collapses; `tone="danger"` tints background 5% red with a 24% red ring and a red title.
- Cards never sit inside bordered cards. Nesting is only a sunken tray holding raised cards (`DESIGN.md:64`).
- `Widget` (dashboard card): radius widget 22px, 16px padding, medium headline title.
- Lists directly under a card title start with a hairline so title and first row do not read as one block (`DESIGN.md:297`).

### 4.5 Tables (`ui/Table.svelte:197-441`)

- CSS grid with `subgrid` rows, not `<table>` layout. Row height 44px (`2.75rem`); `dense` 36px; `compact` uses `0.75rem` side padding. Cell padding `0 0.75rem`, first/last `0 1rem`. Gap between cell children `0.5rem`.
- Header: sticky, 36px, `bg-surface` at 92% with `blur(12px) saturate(1.4)` inside an inset card (flat `bg-sheet` otherwise), caption-size labels, muted, a 1px `border-default` rule inset by the side padding.
- Rows: a 1px hairline above each row except the first, inset by the side padding. Hover fills a rounded `bg-hover` strip inset `0.125rem 0.375rem` and hides the adjacent hairlines. Selected = `bg-active`. Numbers right-aligned, tabular, default colour. No cell borders, no zebra, no outer box other than the card ring.
- Docs prose tables use the same card ring: `padding: 0.625rem 0.875rem` cells, 13px text, header muted weight 550 (`orchard.css:391-415`).
- Request-log style tables use `Table dense` with a `StatusBadge` for HTTP status (`DESIGN.md:257`). Truncate names at the end; middle-truncate only hashes, IDs and paths.

### 4.6 Badges and status (`ui/StatusBadge.svelte:26-101`, `ui/Badge.svelte:16-67`, `DESIGN.md:303-313`)

- `StatusBadge`: 22px tall pill, `padding: 0 0.5rem`, gap 6px, 12px, weight 550. Subtle style = step-2 tint background plus step-9 text (success green, warning/progress amber, error red, info blue, neutral = `bg-active` + muted). Solid style = step-7 fill with contrast text. A `plain` style shows only dot and default-colour text.
- Status dot: 8px nucleus, always the same size; colour carries the state (green healthy, amber in progress, red broken, blue queued, grey stopped, violet new rollout). The ring around it may vary but never moves layout.
- `Badge` (non-status label): 20px tall, radius 6px, `padding: 0 0.375rem`, 12px weight 550 tabular; tones neutral, accent, success, warning, error, info using step-3 backgrounds.
- Rules: red only means broken, amber only in progress, green only healthy. Status is never colour alone (word or icon plus colour). Status labels are regular weight when healthy, semibold only for failures (`DESIGN.md:266-273`).
- Severity uses four rising bars plus a label (`SeverityMeter`) so rank is not colour only.

### 4.7 Buttons (`ui/Button.svelte:81-222`)

| Size | Height | Padding x | Radius | Font | Gap |
| --- | --- | --- | --- | --- | --- |
| sm | 28px | 10px | 9px | 13px | 5px |
| default | 32px | 13px | 10px | 14px | 6px |
| lg | 40px | 18px | 12px | 15px | 8px |

- Weight 550, tracking -0.005em, `line-height: 1`, no border. Icon-only buttons are square (28, 32, 40px). Capsule shape (`999px`) is for toolbar strips and card-header actions.
- Variants: `primary` (accent fill, white text, `0 1px 2px ink 14%` shadow, hover = `accent-solid-hover`), `secondary` (`ink 7%` fill, hover 11%, default text), `tinted` (accent 13% fill, accent text, hover 19%), `ghost` (transparent, muted text, hover `ink 7%` + default text), `danger` (red 12% fill, red-9 text, hover 18%), `media` (for images only, skip).
- States: pressed `scale(0.96)`; disabled opacity 0.4; loading keeps width with a spinner and opacity 0.75; focus is the global ring. One primary per view.

### 4.8 Forms and inputs (`ui/Input.svelte:71-177`, `DESIGN.md:378-382`)

- Input height 32px (sm 28, lg 36), radius 10px, `padding: 0 0.6875rem`, 14px, no border: fill `ink 6%` with an inset `0.5px ink 6%` ring; hover 8%; focus switches to `bg-surface` with the 1px accent ring plus 3.5px 22% halo; error = red 7% fill; placeholder muted; `short` max width 12rem; `mono` uses the mono font 13px; suffix and leading icon slots.
- Single-column forms put the label above a full-width control. Inline label-left rows are only for settings lists (`SettingsList`: 56px rows, hairlines, label left, control right).
- Independent toggles and pickers save instantly (revert and toast on failure); multi-field forms end in `FormActions` (Cancel then primary, right-aligned, with a one-line consequence hint). Never a Save button in a card header.
- Filter bar above event lists: capsule text input, capsule `SegmentedControl` for the main dimension, capsule dropdowns for the rest, removable chips, a ghost "Clear" that appears only while filtered (`DESIGN.md:432-440`).
- Secret fields use `SecretInput` (masked, reveal toggle, mono when shown).

### 4.9 Dialogs and sheets (`app.css:651-730`, `DESIGN.md:168-169`)

- `Modal`: radius sheet 28px, background `--bg-raised`, shadow overlay plus inset `0.5px` top highlight, `--modal-pad: 1.5rem`, width `min(100vw - 2rem, 28rem)`; sizes sm 22rem, lg 40rem, xl 56rem; max height `min(85vh, 48rem)`; backdrop `rgb(0 0 0 / 0.28)`. Native `<dialog>`.
- Footer: ghost Cancel then the action, both capsules. Destructive confirmation uses `ConfirmModal`; deleting a named thing is confirmed by typing its name (`DESIGN.md:189`). The dialog fades on the `settle` curve (no rise or scale).
- `Sheet` is the side panel for create/edit.

### 4.10 Empty, loading, error and stale states

- Empty (`ui/EmptyState.svelte:24-61`): centred column, `padding: 3rem 1.5rem`, 40px icon tile (radius 14px, `bg-active`, muted glyph), title headline 650, description 14px muted max 44ch, action `margin-top: 1rem`. Always has an action.
- Loading (`DESIGN.md:171`): `Skeleton` for loads under about a second (fades in after 160ms so fast loads never flash it, shimmer 2.2s); `LoadingBar` for slow loads, shown only after 300ms, determinate when countable, with a quiet failure line plus Retry; spinners only inside controls. A section whose content may be empty loads header-only and lets rows arrive. A skeleton and its replacement sit in one `Swap` so height morphs instead of jumping.
- Error and warnings: `Alert` (`ui/Alert.svelte:39-105`): `padding: 0.875rem`, radius card, `inset 0 0 0 1px` tone border, tone background step 2, icon in tone colour, title 650, body muted, actions right. Problems on a page live in one stack (`AlertStack`), never as banners between tabs and content. Non-critical alerts are dismissible for the session.
- Honesty rules: an error is never shown as clean (`scanStatus`, `DESIGN.md:255`); a value of 0 with traffic is drawn, an undefined value is a gap (hatching or dashed bridge), never a line at zero (`DESIGN.md:441-447,252`); copy states what is true now, sentence case, no hedging, no exclamation marks, no em dashes (`DESIGN.md:43-58`).
- Toasts for "something happened": capsule, solid status fill with white glyph, title on one line.

### 4.11 Charts and metrics (`ui/Metric.svelte`, `DESIGN.md:191,247-259`)

- `Metric`: label (callout muted) above, value (title-2 650 tabular) with a muted unit, detail (caption muted, tone-coloured when needed), optional `Sparkline` slot at `margin-top: 0.5rem`. Healthy sparklines are neutral; only pressure turns amber or red (neutral until 85% of a limit, then amber, then red).
- Form follows data: rates are areas, durations are lines, event counts are bars stacked by cause, rankings are `TopList`. One crosshair and one time range per page. Deploy and incident markers as lines or bands. Charts side by side share the y-axis gutter width.
- Usage against a limit: bar with a warning tick, value as "used of max, %" in the zone colour, "Not measured" instead of an empty bar.

### 4.12 Responsive behaviour

- Dashboard: sidebar hides at 900px (mobile top bar); page padding drops at 640px; aside columns collapse at 1024px; modals shrink to `100vw - 2rem`. `FieldGrid` collapses to one column in narrow containers.
- Docs (seen at 944x656): sidebar stays as a floating panel from 800px (`50rem`); the right "On this page" rail becomes a bar above the article below 1152px (`72rem`); header search stays; page content keeps 42rem max.
- Verify dashboard-like screens at 1440x900, 1440x820, 1280x760 (`DESIGN.md:201`).

### 4.13 Spacing rhythm (`DESIGN.md:11-12,291-301`)

- Only 4, 8, 12, 16, 24, 32, 48, 64px.
- A container's padding is at least 1.5x the gap between its children; gaps between groups are about 2x gaps inside a group. Title sits 12px above content, always less than the card padding.
- Observed values: page main stack 24px; aside stack 24px; main/aside gutter 32px (20px inside dashboard card grids); card padding 16px (24px for large cards); nav row gap 4px; modal padding 24px; header-to-body gap 24px; metric label/value/detail gap 4px.

## 5. Spacing rules for the admin (build these exactly)

| Where | Value | Replaces (current file:line, `admin/src/styles/index.css`) |
| --- | --- | --- |
| Page content padding | 32px sides, 32px top, 64px bottom; 16px sides and 24px top at 640px and below | `.content` padding (check at build) |
| Gap between stacked blocks on a page | 24px | `.page-stack` gap 10px (:229) |
| Page header margin-bottom | 24px; title block internal gap 4px; meta margin-top 8px | `.page-header` (:230) |
| Section title to its content | 12px | `.section-block` gap 8px (:236) |
| Card padding | 16px all round; title-to-body 12px | `.panel-head` 8px 12px, `.panel-body` 10px 12px gap 8px (:250,254) |
| Gap between cards in a grid | 16px (20px for dashboard columns) | `.tile-grid`, `.kpi-strip`, `.two-column` gap 10px (:245,320,321) |
| Gap inside a card between children | 8px for tight rows, 12px for groups | `.panel-body` gap 8px |
| Table row height | 44px default, 36px dense; cell padding 12px, edge padding 16px | `.data-table` (check at build) |
| Sidebar | panel inset 10px from window, 8px inner padding, 4px between items, 14px before each section label | `.sidebar`, `.nav-section + .nav-section` margin 12px (:150) |
| Buttons in a row | 8px gap | `.page-actions` gap 8px, keep |
| Form field stack | label above control, 8px label gap, 16px between fields, 24px before the action row | `.desk-field` gap 4px (:255) |

Checks the build agent must run: no two sibling blocks closer than 16px; any container padding at least 1.5x its child gap; the group gap about twice the inner gap; no two filled highlights touching (hover and selected rows keep 4px between them).

## 6. Admin component inventory

### 6.1 Orchard component to admin page map

| Orchard concept | Where used in the admin |
| --- | --- |
| `Page` (header: title, description, meta, actions, optional aside) | every page; replaces `PageHeader` |
| `SectionCard` / `Widget` | every grouped block; replaces `Panel` |
| `Metric` (+ `Sparkline`) | Overview, Rooms, Match health, Economy, Bot usage; replaces `StatTile` |
| `Table` (inset, dense) | Rooms, Economy, Bot usage, Diagnostics, Audit log; replaces `DataTable` |
| `StatusBadge`, `StatusDot`, `Badge` | all pages; replaces current `StatusBadge` |
| `Alert` / `AlertStack` | notices and errors; replaces `ResourceNotice`, `ActionResult` |
| `EmptyState`, `Skeleton`, `LoadingBar` | replaces `StateDisplay` kinds empty / loading / stale |
| `CheckList` | Overview readiness, Diagnostics checks |
| `SegmentedControl` (capsule, sm) | time range in Match health, Economy, Bot usage; replaces `RangeControl` |
| `UnderlineTabs` / `PageTabs` | views inside a page (existing `desk-tabs`) |
| `Modal` / `ConfirmModal` | Providers, Release; restyles `ConfirmDialog` |
| `Field` + `Input` / `Textarea` / `SecretInput` | Providers credentials, Release message |
| `SettingsList` / `SettingRow` / `ActionRow` | Providers, Release |
| `Disclosure` | long sections (Diagnostics detail) |
| `ControlGroup` | toolbar: range + refresh |
| `RelativeTime`, `MiddleTruncate`, `CopyButton`, `Kbd` | Audit log, Rooms IDs, Providers |
| `TimeChart`, `MetricPanel`, `TopList`, `CapacityList`, `Ring` | Match health, Economy, Bot usage, Overview process load |

### 6.2 Per page

| Admin page | Orchard mapping |
| --- | --- |
| **Overview** | `Page` with the verdict as a `StatusBadge` in meta plus freshness; dashboard column layout (1.618fr : 21rem) with `Metric` widgets for live counters and process load; "Needs attention" as one `Widget` in the aside (replaces `attention-list`); readiness as `CheckList` (dot first, value right-aligned); `MiniBars` become Orchard-style bars or `Sparkline` inside a `Metric`. |
| **Rooms** | `Page`; filter bar (capsule search, `SegmentedControl` for state, dropdown for mode, ghost Clear); two dense `Table`s with `ItemLabel` (name plus muted detail), `StatusBadge`, tabular numeric columns; `Metric` strip above; selected row opens a `Sheet` for detail if the page needs one; `EmptyState` with an action. |
| **Match health** | `Page` with range `SegmentedControl` in actions; `MetricPanel`-style cards: rates as areas, event counts as stacked bars, duration as lines; `Metric` strip; missing data as a gap, zero as a reading. |
| **Economy** | `Metric` strip; one `Table` for markets and adoption; `TopList` for rankings; range control; `StatusBadge` for flags. |
| **Bot usage** | `Metric` strip; usage `Table`; range control; provider notice as `Alert`. |
| **Providers** | `SectionCard` per provider with `SettingsList` rows (label left, control right, 56px rows); `SecretInput` for keys; test and remove as `ActionRow` with `Button variant="danger"` for removal; `ConfirmModal` for destructive steps; `StatusBadge` for connection state; `Alert` for errors. Save pattern: multi-field forms end in `FormActions`. |
| **Diagnostics** | `CheckList` for readiness and pipeline health; dense `Table`s; `StatusBadge`; `Alert` for failing checks (one stack). |
| **Release** | `Page`; status in meta; maintenance and drain as `SectionCard`s of `ActionRow`s; the irreversible drain in a `SectionCard tone="danger"`; message `Field` + `Textarea`; `FormActions`; `ConfirmModal` with typed confirmation for drain; result shown as `Alert` in place or a toast (replaces `ActionResult`). |
| **Audit log** | filter bar then one dense `Table`: `RelativeTime`, actor `Badge`, action, target (middle-truncated IDs with `CopyButton`), `StatusBadge`; `EmptyState` with Clear action when a filter has no results. Orchard also has an `AuditLogList` component (`components/AuditLogList.svelte`) for the same job. |

## 7. Current admin components: delete, keep or replace

Paths under `admin/src`.

| Item | Action | Note |
| --- | --- | --- |
| `styles/index.css` (453 lines: parlor palette, 2px radius, 1px `--edge` borders, dashed placeholders, Jersey 15) | **Delete and replace** with `styles/tokens.css`, `styles/base.css` and per-component CSS using tokens (section 2) | Remove IBM Plex Mono and Jersey 15 `@font-face` use in the admin. The game keeps its own copies |
| `shell/AppShell.tsx` (194 lines) | **Replace layout, keep logic** (routing, collapse state, theme switch, mobile nav) | Floating sidebar panel in a tinted frame; drop the 52px `.topbar`; move freshness and refresh into `Page` actions and meta; mobile top bar at 900px |
| `lib/navigation.ts` | **Keep** sections and routes; drop `hint` text from the sidebar | Orchard nav rows are one line; put hints in page descriptions |
| `lib/theme.ts`, `public/theme-init.js` | **Keep** (light, dark, system via `data-theme`) | Re-point token selectors to `:root[data-theme='dark']` |
| `components/ui/PageHeader.tsx` | **Replace** with `Page` header (title 32px 650, description 15px muted, meta, actions) | Remove Jersey 15 display and accent eyebrow |
| `components/ui/Panel.tsx` | **Replace** with `SectionCard` | Keep props (`title`, `description`, `actions`, `tone`, `busy`, `aria-labelledby`); header-only collapse; tone `danger` |
| `components/ui/StatTile.tsx` | **Replace** with `Metric` | Keep flag and comparison semantics as `detail` tone |
| `components/ui/StatusBadge.tsx` | **Replace** | Keep the status vocabulary (ok, warn, bad, info, unknown) mapped to success, warning, error, info, neutral; always icon or word plus colour |
| `components/ui/DataTable.tsx` | **Replace styling, keep behaviour** (sorting, sticky header, keyboard, `table-wrap` scroll) | Hairline rows, 44px/36px, no outer box border |
| `components/ui/StateDisplay.tsx` | **Replace** | Split by kind: loading to `Skeleton`/`LoadingBar`, empty to `EmptyState`, error/denied/stale/suppressed to `Alert`. Keep the existing rule that every non-OK state has its own icon, tone and word (commit `70b074c2`) |
| `components/ui/ResourceNotice.tsx` | **Replace** with `Alert` | |
| `components/ui/ActionResult.tsx` | **Replace** with `Alert` or toast | |
| `components/ui/ConfirmDialog.tsx` | **Keep logic, restyle** to Orchard `Modal` | Keep focus trap and escape handling and its tests; radius 28px, 24px padding, capsule footer, danger button as tinted red |
| `components/ui/RangeControl.tsx` | **Replace styling** with capsule `SegmentedControl` | Keep API |
| `components/ui/FreshnessStamp.tsx` | **Keep logic, restyle** as `RelativeTime` in page meta | |
| `components/ui/Skeleton.tsx` | **Restyle** to delayed-fade bone with sheen | |
| `components/ui/RouteBoundary.tsx`, `cn.ts` | **Keep** | |
| `components/charts/*` (sparkline, MiniBars, hooks) | **Keep**, restyle colours via tokens | Neutral line when healthy; amber and red only under pressure; gaps for missing data |
| `pages/providers.css` | **Keep or merge** into the Providers page styles using tokens | |
| `pages/*.tsx`, `*.test.tsx`, `lib/*` data code | **Keep**; only markup and class names change. Update tests that assert on class names or copy | |
| `@phosphor-icons/react` icons | **Replace** with `lucide-react` equivalents | Used: ArrowSquareLeft, ArrowSquareOut, ArrowsClockwise, Broadcast, ChartLine, CircleNotch, Clock, Cpu, EyeSlash, FileX, ListBullets, LockKey, Minus, Monitor, Moon, Plugs, Pulse, RocketLaunch, SidebarSimple, SignOut, SquaresFour, Sun, Tray, Warning, WarningCircle |
| `admin/components.json` (shadcn "new-york", `@bklit` registry) | **Delete or ignore**; components are hand-written | Not used for the redesign |

## 8. Screenshots

Folder: `C:\Users\jerem\.t3\worktrees\Poorup\t3-32fa526d-81a6eb82df34f8ef\qa-artifacts\orchard-reference\` (24 PNG files, captured with Playwright 1.60 and Chromium, public pages only, no login). Names are `<page>-<size>-<scheme>.png`, sizes `desktop` 1440x900 and `tablet` 944x656. Docs support light and dark (the site defaults to dark; light was forced with `localStorage['starlight-theme']='light'`, per `apps/docs/src/overrides/ThemeProvider.astro`). The marketing site has one red theme; its "dark" captures are visually identical to light.

| Page | URL | What it shows |
| --- | --- | --- |
| `docs-home-*` | `https://docs.orchard.hackclub.com/` | Docs landing: floating sidebar with filter, "Get started" group, hero with primary button and prompt-copy split button, 4 quick cards, "Browse the docs" 4-column card grid |
| `docs-features-*` | `/start/features/` | Article page with breadcrumbs, 42rem prose column, "On this page" rail |
| `docs-instance-admin-*` | `/operate/instance-admin/` | Admin-relevant article: nested sidebar with active pill, breadcrumbs, last-updated action row, bordered card table of admin pages |
| `docs-audit-logs-*` | `/teams/audit-logs/` | Audit log article: same shell, card tables of who can read logs |
| `site-home-*` | `https://orchard.hackclub.com/` | Marketing hero on solid red with wave divider, install command block, primary white button |
| `site-templates-*` | `/templates` | Public catalogue page: giant "templates" heading, search field, pill filters, card grid (nearest public thing to a data page) |

Each combination exists for `{light, dark} x {desktop, tablet}`, for example `docs-instance-admin-desktop-light.png`, `docs-instance-admin-desktop-dark.png`, `docs-instance-admin-tablet-light.png`, `docs-instance-admin-tablet-dark.png`. Prefix every filename with the folder above.

Not captured: the logged-in dashboard (needs a login), the `/dev/ui` catalogue (dev server only).

## 9. Licence and what cannot be copied

**Licence found:** `LICENSE` is GNU AGPL v3; root `package.json`, `apps/frontend/package.json`, `apps/docs/package.json` and `apps/landing/package.json` declare `AGPL-3.0-only`. Poorup's `LICENSE` is MIT (`LICENSE:1`).

**Is copying allowed? Not into the MIT admin.** Copying Orchard's CSS, Svelte components, `tokens.css`, `scales.css`, `orchard.css`, `palette.css` or the spring tables makes the admin a derivative work. The AGPL then applies to it as a whole (including the network-use clause, section 13, since the admin is served over a network), which conflicts with keeping the admin under MIT. Only copy if the owner explicitly decides to license the admin as AGPL-3.0 and accepts the source-offer duty. This is a reading of the licence, not legal advice.

**Proposed visual match without copying code (the plan):**
1. Treat this spec as the source. It records design facts (sizes, radii, hex values, rules). Write the admin's CSS, tokens and React components from scratch with Poorup names (`--desk-*`, section 2), not Orchard's variable names, class names, comments or file layout.
2. Use only the semantic anchor colours in section 2, not the generated ten-step ladders in `scales.css`/`palette.css`; derive hover and tint states with `color-mix` as the admin does today. Whether bare hex values are protectable is a judgement call; if the owner wants certainty, ask the maintainers (the contact in `TRADEMARK.md` is `hi@leafd.dev`) or choose a nearby original palette.
3. Do not paste or port any `.svelte` file or `<style>` block, and do not translate one line by line. Build from the rules in section 4.
4. Add `docs/` or `public/assets/fonts/README` credits for fonts (OFL), and lucide (check its licence at install time; not verified here).

**Cannot be used at all:**
- Orchard and Hack Club names and logos, the Orpheus mascot, and the "Hack Club" flag graphic (`TRADEMARK.md`: "The marks ... not covered by the AGPL"). Do not use the logo in the admin sidebar; keep Poorup's own mark. Do not name the admin "Orchard".
- Orchard brand art: the cloud mark, the red wave landing hero, `AsciiVine`, `Aura` and `MeshGradient`, Liquid Glass rims, pixi shaders.
- The font files from Orchard's repo are OFL and reusable in principle, but source them from the upstream font project and ship the OFL text.

**Features the admin does not need:** the runtime theme engine and user-picked palettes, org and project switcher, command palette, aura and spotlight media, island pills and sheets, terminal and log viewer, build rail, DNS setup, git host marks, `Dock`/`Shelf`, onboarding modals, PostHog telemetry, `@tanstack/query` (the admin has its own `useAdminResource`), the `corner-shape` superellipse (Chromium-only; plain radii are fine), and the spring motion tables.

## 10. Top visual rules for the build agents

1. Two surface levels only: tinted app frame behind, surface cards on top with a 1px hairline ring and a soft shadow. No hard grey borders, no dashed placeholders, no nested bordered cards.
2. Spacing from the 4px grid only. 24px between stacked blocks, 16px card padding, 12px title-to-content, 4px between nav rows. Container padding at least 1.5x the child gap.
3. Type: Plus Jakarta Sans 14px body at weight 450; weights 450, 550, 650 only; hierarchy from weight and muted tone, not size. Page title 32px 650; card title 15px 650. Tabular numbers. Mono only for IDs and code.
4. Radii: 10px controls, 14px cards and tables, 18px sidebar panel, 28px dialogs. Nested radius equals outer radius minus the gap.
5. Floating rounded sidebar (16rem, collapsible to 3.25rem), 36px single-line nav rows, active row = raised pill with accent icon, section labels in 12px 650 faint, no hint lines.
6. One primary button per view (32px, accent fill); secondary buttons are tinted neutral, ghost for toolbars; destructive is a tinted red button, never a red outline.
7. Colour means something: accent for focus and the primary action only; green, amber, red and blue only for status; status always carries a word or icon, never colour alone.
8. Tables: 44px rows (36px dense), hairline separators, sticky muted caption header, right-aligned tabular numbers, rounded hover strip, no cell borders.
9. Every state is designed: loading skeleton that appears late, empty state with an action, one alert stack per page, error never shown as clean, missing data is a gap and zero is a reading.
10. Focus is a 2px accent outline with 2px offset (inside scroll containers: -2px); motion is 140-220ms on transform and opacity only, and only for user-caused changes; honour reduced motion. Keep faint text at or above 4.5:1 (use the adjusted faint values) and never put it on `bg-active`.
