import type { GlassParams, Theme } from './params.ts';

/**
 * The visitor's accessibility settings that change how glass is drawn.
 * Each one left undefined follows the system setting (CSS media queries).
 */
export interface AccessibilityPrefs {
  /** `prefers-reduced-transparency: reduce` → much more opaque, frostier glass. */
  reduceTransparency?: boolean;
  /** `prefers-contrast: more` → more opaque glass and a clear outline. */
  increaseContrast?: boolean;
  /**
   * `prefers-reduced-motion: reduce` → no moving highlight or press squish.
   * Nothing in the glass moves yet; the interactive effects will honour this.
   */
  reduceMotion?: boolean;
}

const QUERIES = {
  reduceTransparency: '(prefers-reduced-transparency: reduce)',
  increaseContrast: '(prefers-contrast: more)',
  reduceMotion: '(prefers-reduced-motion: reduce)',
} as const satisfies Record<keyof AccessibilityPrefs, string>;

type Key = keyof typeof QUERIES;
const KEYS = Object.keys(QUERIES) as Key[];

/** System settings, with explicit overrides on top. Call only in the browser. */
export function readAccessibility(win: Window | null | undefined, overrides: AccessibilityPrefs = {}): Required<AccessibilityPrefs> {
  const out = {} as Required<AccessibilityPrefs>;
  for (const k of KEYS) {
    const forced = overrides[k];
    out[k] = forced ?? (win?.matchMedia?.(QUERIES[k]).matches ?? false);
  }
  return out;
}

/** Calls `onChange` whenever one of those system settings changes. Returns an unsubscribe. */
export function watchAccessibility(win: Window | null | undefined, onChange: () => void): () => void {
  if (!win?.matchMedia) return () => {};
  const lists = KEYS.map((k) => win.matchMedia(QUERIES[k]));
  for (const l of lists) l.addEventListener?.('change', onChange);
  return () => {
    for (const l of lists) l.removeEventListener?.('change', onChange);
  };
}

/**
 * Adjust resolved params for accessibility. Pure: the same input gives the same
 * output. The glass keeps its shape and bend; it just stops being see-through
 * enough to hurt legibility.
 */
export function applyAccessibility(p: GlassParams, prefs: AccessibilityPrefs, theme: Theme): GlassParams {
  const out: GlassParams = { ...p };
  const dark = theme === 'dark';
  if (prefs.reduceTransparency) {
    out.tintAmount = Math.max(out.tintAmount, dark ? 0.85 : 0.9);
    out.blur = Math.max(out.blur, 12);
    out.chromatic = 0;
    out.ambient = 0;
  }
  if (prefs.increaseContrast) {
    out.tintAmount = Math.max(out.tintAmount, dark ? 0.75 : 0.8);
    out.chromatic = 0;
    out.outline = 1;
  }
  return out;
}
