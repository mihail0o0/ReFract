# ReFract — liquid glass library by Remenex

## What this is
ReFract is a JavaScript library that applies Apple-style **liquid glass** (iOS 26 look) to any HTML element via attributes. First target is **Webflow** (no build step, add a script + attributes in the Designer). Later it will get adapters for React, Next.js, Vue, etc. — plan for them now, **do not build them yet**.

Status: planning done, nothing built yet. This file is the design brief agreed before coding.
The phased build plan lives in **`docs/PLAN.md`** — read it before starting work and keep it updated as phases complete.

## Naming
- Product name: **ReFract**
- Attribute namespace: **`rmx-refract-*`** (`rmx` = Remenex). Chosen for searchability over shorter options.
- Remenex will ship more libraries under the same scheme: `rmx-` + one readable word per library (e.g. future `rmx-motion-*`, `rmx-form-*`). Keep this convention consistent.
- CSS custom properties: `--rmx-refract-*`
- JS global (CDN build): `Refract`
- Also silently accept `data-rmx-refract-*` (valid-HTML alias), but document `rmx-refract-*` as primary.
- All lowercase, kebab-case.

## Goals / principles
1. **Zero-config works.** One attribute turns the effect on with good defaults.
2. **Powerful but minimal.** Small core attribute set; deep customization available but never required.
3. **Light and dark** both look right, automatically.
4. **As faithful to liquid glass as the browser allows**, with a graceful fallback.
5. **Framework-agnostic core.** Webflow is just the first adapter.

## Rendering tiers (progressive enhancement)
**Tier `full`** — Chromium (Chrome, Edge, Arc, Opera):
- Real refraction: SVG displacement filter applied through `backdrop-filter: url(#id)`.
- Displacement map generated **per element** from its actual size and computed `border-radius` (lens bends at edges, not generic noise). Regenerate on resize (ResizeObserver).
- Plus: blur + saturation, specular rim, inner glow, subtle chromatic edge, cursor-following highlight.

**Tier `fallback`** — Safari, all iOS browsers, Firefox, low-power, or tier-full failure (called "lite" in early notes):
- `backdrop-filter: blur() saturate()` (+ `-webkit-` prefix), specular rim and inner glow via layered inset box-shadows and gradient pseudo-elements, cursor highlight. No warping.
- Must still clearly read as liquid glass — a large share of real visitors (every iPhone) will see this tier.

**Detection:** do not trust `CSS.supports('backdrop-filter','url(#x)')` alone (some engines report support without rendering). Detect Chromium specifically + supports check. Allow override for testing: `rmx-refract-tier="full|fallback"` per element and a URL flag (e.g. `?refract=fallback`).

**Accessibility:** `prefers-reduced-transparency` → more opaque glass; `prefers-reduced-motion` → no highlight/press animation.

**Performance:** tier full is GPU-heavy. Only activate elements near the viewport (IntersectionObserver), cap concurrent full-tier elements (configurable), degrade extras to fallback.

## Attribute API (core set — keep it small)
```html
<!-- zero config -->
<div rmx-refract>...</div>

<!-- preset -->
<div rmx-refract="pill">...</div>

<!-- fine-tuning -->
<div rmx-refract rmx-refract-bend="0.6" rmx-refract-blur="8" rmx-refract-tint="#ff4a1c" rmx-refract-theme="dark">...</div>
```

Value rules (so they are easy to write): sizes are **whole px** (`8`), strengths are **0–1** (`0.4`, also `40%` or `subtle`/`medium`/`strong`/`none`), the light angle is **whole degrees** (`-45`) or a side (`top-left`). Out-of-range values are clamped, unreadable ones warn in the console and are ignored.
**Transparency (frost) is not a setting** — it comes from the preset (`clear` vs the rest) and the theme, so glass always reads as glass.

| Attribute | Values | Default |
|---|---|---|
| `rmx-refract` | empty or preset: `panel`, `pill`, `card`, `clear`, `control`, `dock`, `button` | `panel` |
| `rmx-refract-blur` | whole px, 0–40 | 6 (clear: 2) |
| `rmx-refract-bend` | 0–1, how strongly the edge bends the backdrop (0.5 = Apple) | 0.5 |
| `rmx-refract-edge` | whole px, 0–80, how far in the bending reaches | 20 |
| `rmx-refract-rim` | 0–1, edge highlight | 0.3 (dark/control higher) |
| `rmx-refract-gloss` | 0–1, soft shine inside the edge | 0 (button 0.45) |
| `rmx-refract-dispersion` | 0–1, rainbow fringe | 0.05 |
| `rmx-refract-shadow` | 0–1, drop shadow | 0.3 (dark 0.5, clear 0) |
| `rmx-refract-light` | degrees or side (`top-left`) | 0 (top) |
| `rmx-refract-tint` | any CSS colour | none |
| `rmx-refract-theme` | `auto` / `light` / `dark` | `auto` |
| `rmx-refract-interactive` | flag: cursor highlight + press squish | off (on for `button`) |
| `rmx-refract-tier` | `auto` / `full` / `fallback` | `auto` |

The public settings live in core as `GlassConfig` / `CONFIG_SPEC` (`packages/core/src/config.ts`) and map onto the internal, bench-tuned `GlassParams`; the attribute parser is `packages/attributes/src/parse.ts`.

Shape, size, padding, radius come from the element's own styles (set in Webflow Designer) — the library reads them, never forces them. Continuous (squircle) corners are drawn by Remenex's squircle helper, not by ReFract; ReFract only needs to be told (`cornerSmoothing`) so the bend follows that outline.

## Customization levels (each overrides the previous)
1. Built-in defaults
2. Presets (`rmx-refract="pill"`)
3. Site-wide CSS variables (`--rmx-refract-blur`, `--rmx-refract-tint`, …)
4. Per-element attributes
5. JS config: `Refract.config({ presets: {...}, maxFullTier: n, ... })` — power users only

## Theme `auto` resolution order
1. Nearest ancestor with `rmx-refract-theme`
2. Luminance of the effective background behind the element
3. `prefers-color-scheme`

Light glass: brighter rim, darker drop shadow. Dark glass: softer rim, lighter inner glow.

## Architecture (monorepo, TypeScript)
**TypeScript everywhere, `strict: true`** — type safety is a hard requirement. Tooling: pnpm workspaces, Vite (bench, demo, library builds), Vitest (unit), Playwright + Chromium (visual comparison).
```
packages/
  core/         @remenex/refract-core
                attach(element, options) → { update(opts), destroy() }
                No DOM scanning, no framework, no globals on import.
  attributes/   @remenex/refract
                Scans [rmx-refract], MutationObserver for elements added later
                (Webflow CMS lists, interactions), maps attributes → options, calls core.
                Builds the CDN/UMD bundle exposing `Refract`. This is the Webflow build.
  react/        (LATER — do not build) <Refract> component + useRefract() hook over core
  vue/ etc.     (LATER — do not build)
bench/          visual testing bench vs Apple reference captures (phase 1)
demo/           public demo page
```
Hard rules:
- **SSR-safe:** nothing touches `window`/`document` at import time, only inside `attach()`/init. Required for future Next.js.
- Core knows nothing about attributes or Webflow.
- Distribution: npm + jsDelivr CDN from the same source.

## Webflow notes
- Install = one `<script>` (and CSS if separate) in Site Settings → Custom Code.
- Squircle corners (remenex-squircle / monoco) clip with `clip-path`. Chromium then drops that clip for the glass's backdrop if an ancestor uses `overflow: hidden` + `border-radius` — use `clip-path: inset(0 round Xpx)` on such ancestors instead. The clip also hides the element's own box-shadow (put the shadow on a wrapper/sibling).
- Custom code does not run in the Designer canvas; effect visible only in Preview / published site. Document this.
- Webflow components (nav, cards, buttons, dock, …) come in a later phase as a cloneable project / Webflow Library built on top of the attributes.

## Roadmap
Detailed in `docs/PLAN.md`. Order agreed with the owner:
0. **Scaffold** — monorepo, TS strict, tooling.
1. **Testing bench** — Apple liquid glass reference captures vs our render, diff + scores, live tuning, and a way for the owner to mark problems for Claude to fix.
2. **Library, tier `full`** — as close to pixel-perfect as possible; reasonable performance; "okay" compatibility is acceptable.
3. **Library, tier `fallback`** — the broadly compatible fallback, tuned on the same bench.
4. Demo page → Webflow cloneable components → React / Next.js adapters, then others.

## Context
Purpose right now: testing / internal experimentation at Remenex. Owner is a web designer and Webflow developer.
