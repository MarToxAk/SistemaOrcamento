---
phase: 58-padronizacao-visual-de-todas-as-paginas-do-frontend
plan: 10
subsystem: ui
tags: [public-shell, wcag, contrast, next, react, server-components]
requires:
  - phase: 58-01
    provides: wave 1 shell groundwork (no direct code dependency)
provides:
  - "Pure WCAG contrast helpers (normalizarHex, razaoDeContraste, corDoTextoSobre, corDoFoco)"
  - "PublicShell (default export) and PublicContato, server-compatible, scoped pa-public-* styles"
  - "Executable check script checar-public-shell.mjs (13 contrast cases + 13 static cases)"
affects: [58-18, 58-19]
tech-stack:
  added: []
  patterns:
    - "Props-only, hook-free shell usable from server and client components"
    - "Company color enters inline style only through normalizarHex (#rgb/#rrggbb)"
key-files:
  created:
    - apps/frontend/src/components/public-shell/contraste.ts
    - apps/frontend/src/components/public-shell/public-shell.tsx
    - apps/frontend/scripts/checar-public-shell.mjs
  modified: []
key-decisions:
  - "Tokens scoped under .pa-public as --pub-* so they never collide with --bg/--line/--accent from globals.css"
  - "Page background comes from .pa-public (min-height 100vh), no body rule"
  - "PublicShell does not load Bootstrap; each page picks RecursosBootstrap or the icon link"
patterns-established:
  - "D3 rule: CTA text is white if contrast with white >= 4.5, else ink #1b2431; focus ring uses the company color only if >= 3:1 on cream #f9f7ed, else ink"
requirements-completed: [D-04, D-09, D-13]
duration: 15min
completed: 2026-11-29
status: complete
actuals:
  tokens: 6500
  tasks: 2
  commits: 2
plan_head_before: 61b575a061fb5dfb5c4bb2202c070a631954668d
plan_head_after: b8ec70f48f810129ced086b95e1f6516ed3eece9
---

# Phase 58 Plan 10: PublicShell and contrast helpers Summary

**Server-compatible PublicShell (cream background, brand header on hero gradient, single 480/560 px column) with a tested WCAG rule that picks white or ink CTA text and a safe focus ring for any EMPRESA_COR_PRIMARIA.**

## Performance

- **Tasks:** 2 of 2
- **Files created:** 3 (no existing file touched, no page migrated)

## Accomplishments

- `contraste.ts`: self-contained pure module (zero imports, strip-friendly). `normalizarHex` accepts only `#rgb`/`#rrggbb` (T-58-25), `razaoDeContraste` implements the WCAG 2 relative-luminance ratio, `corDoTextoSobre` and `corDoFoco` encode the D3 rule.
- `public-shell.tsx`: no `"use client"`, no hooks, no admin imports. Renders `div.pa-public` carrying `--pub-cta`, `--pub-cta-texto` and `--pub-foco`, a gradient `header.pa-public-header` with a white logo tile (or `bi-shop` fallback) and company name, and `main.pa-public-main` (max width from `largura`, 16 px side padding, 64 px vertical padding from 576 px). Styles: `.pa-public-card`, `.pa-public-btn` (44 px, full width, disabled/hover states), focus ring, `.pa-public-pill` (via `--pill-bg`/`--pill-texto`), `.pa-public-contato`, reduced-motion rule. Type sizes used are 14, 16 and 20 px with weights 400 and 600; spacing is in multiples of 4 px.
- `PublicContato`: returns null without WhatsApp; otherwise "Dúvidas? Fale conosco:" plus a `https://wa.me/<digits>` link (digits sanitized, T-58-26), text `telefones || whatsapp`.
- Computed behavior: `#0d6efd` and teal `#0e6d73` give white text, `#fae32a` gives ink `#1b2431` text and an ink focus ring; `#0d6efd` keeps itself as focus color.

## TDD Evidence

- RED: `node apps/frontend/scripts/checar-public-shell.mjs` failed with `ERR_MODULE_NOT_FOUND` for `contraste.ts` before the module existed (exit 1).
- GREEN: after creating `contraste.ts`, 13 contrast cases printed OK (exit 0). After the component was added, 13 additional static cases print OK (26 OK lines total).

## Task Commits

1. Task 1: contrast helpers and executable cases - `264794c` (feat)
2. Task 2: PublicShell and PublicContato plus static checks - `b8ec70f` (feat)

## Verification

- `node apps/frontend/scripts/checar-public-shell.mjs`: exit 0, 26 OK lines, no FALHA.
- `tsc --noEmit` (apps/frontend, via the main checkout's node_modules symlinked temporarily and removed afterwards): exit 0, no errors.
- `grep -c "^import" contraste.ts` = 0; `grep -c "use client"` and `grep -c "admin-shell"` on `public-shell.tsx` = 0; `grep -c "pa-public-btn"` >= 1.

## Deviations from Plan

- The plan's verify used `npm --prefix apps/frontend exec -- tsc --noEmit`; the worktree has no node_modules, so `tsc` was run from `apps/frontend` with `../../node_modules/.bin/tsc --noEmit` through temporary symlinks (removed). Same check, same result.
- Both tasks are single commits each (RED observed locally, test and implementation committed together per task) because a committed failing script would break the tree.

No Rule 1-4 auto-fixes were needed.

## Known Stubs

None.

## Threat Flags

None. T-58-25 (inline style injection) and T-58-26 (wa.me digits) are mitigated as planned.

## Notes for downstream plans (58-18, 58-19)

- Pages must load Bootstrap themselves (`RecursosBootstrap` with SRI) or the Bootstrap Icons link; `bi-shop` fallback needs the icon CSS.
- Pass `largura={560}` for pesquisa. Wrap the page content in `div.pa-public-card`; use `button.pa-public-btn` for the CTA and `span.pa-public-pill` with `--pill-bg`/`--pill-texto` for the status pill.

## Self-Check: PASSED

- FOUND: apps/frontend/src/components/public-shell/contraste.ts
- FOUND: apps/frontend/src/components/public-shell/public-shell.tsx
- FOUND: apps/frontend/scripts/checar-public-shell.mjs
- FOUND commits: 264794c, b8ec70f
