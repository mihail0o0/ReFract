# ReFract — build plan

Companion to `CLAUDE.md` (the design brief). This file is the *how* and *in what order*.
Update the checkboxes as work lands.

---

## Phase 0 — Scaffold

- [x] pnpm workspace: `packages/core`, `bench/` (`packages/attributes` comes in phase 2)
- [x] `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`
- [ ] Vite for bench + library builds (core → ESM; attributes → ESM + UMD/IIFE exposing `Refract`)
- [x] Vitest for unit tests, Playwright (preinstalled Chromium) for visual tests
- [x] Prettier + one `pnpm check` command (typecheck + unit); ESLint later if needed

---

## Phase 1 — Testing bench

Goal: a place where Apple's liquid glass and ours sit next to each other on the
**exact same scene**, so "how close are we" is a number, not a feeling — and
where the owner can point at a problem and Claude can pick it up.

### 1.1 The ground-truth problem

Real liquid glass only renders on Apple OS 26 (iOS / iPadOS / macOS Tahoe). A
browser can't produce it, so the reference has to be **captured on an Apple
device**. Random screenshots of iOS aren't comparable pixel-for-pixel — the
background, size, radius and scale all differ. So:

- **Scenes** are defined once in `bench/scenes/*.json`: background image
  (committed to the repo), canvas size, glass shape (x, y, w, h, radius),
  variant (regular / clear, tint), light/dark, scale factor.
- **Reference capture** — a small SwiftUI app (`bench/reference-app/`) reads
  the same scene files, draws the background, puts a `.glassEffect()` shape at
  the same geometry; `capture.sh` runs it in the iOS 26 Simulator and saves
  screenshots to `bench/references/`.
  - **Runs on GitHub Actions** (`.github/workflows/reference-capture.yml`,
    macOS runner, free for this public repo) — the owner's Mac can't run
    Xcode 26 without an OS upgrade, so no local Mac is required. The workflow
    commits the PNGs plus `capture-log.txt` back to the branch.
  - Also runnable on any Mac with Xcode 26.
  - Fallback if the simulator in CI doesn't render glass faithfully: real
    iPhone (iOS 26) screenshots, e.g. our background opened in Photos with
    controls shown/hidden, with geometry measured from the captures.
- Static backgrounds only for scoring (stripes, text, photo, saturated
  gradients, black/white edges — each stresses something different: refraction,
  blur, chromatic edge, rim). Interactive behaviour (highlight, press squish) is
  judged by eye/video, not pixels.

### 1.2 Bench web app (`bench/`, Vite + TS)

- **Scene picker** — choose a scene, our render is placed with the same geometry.
- **Compare views** — side-by-side, onion-skin slider, swipe, *difference
  heatmap*, zoomed loupe on edges.
- **Scores** — per scene: pixel mismatch %, SSIM, mean ΔE (colour), plus
  separate scores for regions: *edge band* (refraction/rim) vs *interior*
  (blur/tint). Region scores tell us *what* is wrong, not just *how much*.
- **Live tuning panel** — every rendering parameter (displacement profile,
  bezel width, refraction strength, blur, saturation, rim, glow, chromatic
  offset…) as sliders; values typed in `src/params.ts`, exportable as JSON so a
  good setting becomes the new default.
- **Problem marking (owner → Claude)** — "Mark" mode: drag a box on any view,
  pick a category (refraction / rim / blur / colour / shadow / other), write a
  note. Saved by the Vite dev server to `bench/feedback/<scene>-<timestamp>.json`
  together with cropped images of reference / ours / diff for that box. Commit &
  push (or share the files) and Claude reads them, fixes, and marks each one
  resolved with the score before/after.

### 1.3 Automated loop (what Claude runs)

- `pnpm bench:score` — Playwright opens every scene headless at fixed DPR,
  screenshots our render, compares with the reference, writes
  `bench/report/latest.json` + an HTML report. Fails if a score regresses past
  the last accepted baseline.
- Claude iterates on the renderer against these numbers; the owner reviews in
  the bench and marks what still looks wrong (numbers miss things eyes see).

### 1.4 Honest expectations

Literal pixel-perfect is not reachable — Apple's compositor does things the web
can't (true per-pixel lens shading, its own blur kernel, adaptive tinting from
content). The target is **"indistinguishable at normal viewing"**: we'll set
concrete thresholds (e.g. SSIM ≥ 0.95 overall, edge band ≥ 0.90) after the
first captures show where the baseline is.

**Status:** bench app, scoring, marking, CLI scorer, 11 scenes, 7 backgrounds and
the capture app/workflow are built. Waiting on the first successful capture run.

**Done when:** scenes + reference captures exist, bench shows all compare views
and scores, marking writes feedback files, `bench:score` runs headless.

---

## Phase 2 — Library, tier `full` (Chromium)

Built *in* the bench: the bench renders through `@remenex/refract-core` from day
one, so every improvement is the library, not a bench-only prototype.

- [~] first-pass renderer exists (lens maps, SVG filter, rim, glow, basic fallback) — tuning starts once references land
- [x] gloss param (soft light-side highlight band inside the bezel) and presets in core as data: `panel`/`pill`/`card` (regular glass, tuned), `clear`, `control`, `dock`, `button` (Control Center look); light + dark variants. Demo: `bench/demos/control-center.html`
- [x] Apple-measured optics: smooth `(1−t)^p` edge bend (38pt peak, 19.5pt zone, narrower on small glass), continuous corners (lens follows them via `cornerSmoothing`; drawing them is left to a squircle helper), soft unclipped rim, size-adaptive frost. Bench mean 90.6.
- [x] dark (ambient colour wash, 81 → 88) and clear (Apple bend, 80 → 95) tuned. Bench mean 92.6.
- [x] public config: `GlassConfig` in core (blur, bend, edge, rim, gloss, dispersion, shadow, light) + attribute parser in `packages/attributes`; preview has a live configurator
- [ ] attributes package: DOM scanner + MutationObserver + CDN build (`Refract` global)
- [x] preview/bench corners via the Remenex squircle approach (monoco, `bench/src/squircle.ts`, preview-only bundle `squircle.js`); library only told via `cornerSmoothing`/`cornerRadius`
- [ ] attributes: optionally read `remenex-radius`/`remenex-smoothing` so squircle elements need no extra ReFract attributes
- [ ] `core`: `attach(el, opts) → { update, destroy }`, fully typed options,
      SSR-safe (no `window`/`document` at import)
- [ ] Displacement map generator: per element from size + computed
      `border-radius`; lens profile (flat centre, bending bezel) as a pure,
      unit-tested function; rendered to canvas → data URL → SVG
      `feDisplacementMap` → `backdrop-filter: url(#id)`
- [ ] Specular rim, inner glow, chromatic edge (split-channel displacement),
      blur + saturation
- [ ] Theme: light/dark resolution order from the brief
- [ ] Interactive: cursor highlight + press squish (respects reduced-motion)
- [ ] Performance: ResizeObserver (debounced map regen, map cache by
      size+radius), IntersectionObserver activation, `maxFullTier` cap → extras
      degrade to fallback
- [ ] `attributes` package: scanner, MutationObserver, attribute → options
      mapping, `data-` alias, presets, CSS-variable layer, `Refract.config()`
- [ ] Tier detection + overrides (`rmx-refract-tier`, `?refract=fallback`)
- Compatibility bar for this phase: current Chrome / Edge / Arc / Opera.
  Everything else simply gets the (temporary, basic) fallback path.

**Done when:** bench scores hit the agreed thresholds in Chromium, the owner has
no open feedback items, and a plain HTML page with one `<script>` works.

---

## Phase 3 — Library, tier `fallback` (compatible fallback)

- [x] Blur + saturate (with `-webkit-`), layered inset shadows for rim, edge band
      and gloss — no SVG filters, inline styles only (no pseudo-elements needed so far)
- [x] Renamed tier `lite` → `fallback` (owner's call)
- [x] Tuned on the same bench scenes: presets carry `fallback` adjustments
      (`Preset.fallback`), bench keeps them in `profiles/fallback-*.json`,
      `TUNE_TIER=fallback pnpm tune <profile>`. Mean 88.4 → 89.5; dark 80 → 84,
      clear 82.6 → 83.6 (clear's gap is the bend itself, which CSS can't do)
- [ ] Cursor highlight (with the interactive work)
- [ ] Verified in Safari / iOS / Firefox (owner's devices or BrowserStack;
      Claude's sandbox only has Chromium, so these checks need the owner)
- [x] Accessibility: `prefers-reduced-transparency` (opaque frost), `prefers-contrast: more`
      (frost + outline), followed live; `accessibility` option forces them for testing.
      `prefers-reduced-motion` is read; it applies once the interactive effects exist
- [x] Bench and preview get a "full vs fallback" toggle (every Apple comparison)

**Done when:** fallback reads clearly as liquid glass on iPhone Safari and Firefox,
signed off by the owner.

---

## Figma compatibility (testing, no plugin yet)

Goal: a glass designed with Figma's Glass effect can be rebuilt in ReFract and
look the same. Plugins for Figma and Webflow come later.

- [x] Mapping Figma → ReFract (`bench/src/figma.ts`, `FIGMA_MAP`): light angle →
      light, intensity → rim, refraction → bend, depth → edge, dispersion →
      dispersion, frost → blur, frame fill → tint; splay not mapped yet
- [x] Manual comparison page (preview `figma.html`): two Figma exports, settings,
      swipe / difference view, attributes, downloads a test case
- [x] Automatic test `pnpm figma` over `bench/figma/<case>/`, scored like the Apple tests
- [ ] First real cases from the owner → calibrate `FIGMA_MAP` (and decide splay)

---

## After v0.1

Demo page → Webflow cloneable components → React / Next.js adapters → others
(see `CLAUDE.md`).
