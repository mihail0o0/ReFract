/**
 * rmx-refract-* attribute text → attach() options. Pure: takes a getter, so it
 * works for element attributes, `data-` aliases and CSS custom properties alike,
 * and is testable without a DOM.
 *
 *   <div rmx-refract="pill" rmx-refract-bend="0.6" rmx-refract-blur="8">
 */
import {
  CONFIG_SPEC,
  isPresetName,
  normalizeConfigValue,
  type AttachOptions,
  type ConfigKey,
  type GlassConfig,
} from '@remenex/refract-core';

export const PREFIX = 'rmx-refract';

/** Words accepted for 0–1 settings, besides numbers. */
const UNIT_WORDS: Record<string, number> = {
  none: 0, off: 0, subtle: 0.25, medium: 0.5, strong: 0.75, max: 1,
};

/** Light direction words, besides degrees. */
const LIGHT_WORDS: Record<string, number> = {
  top: 0, 'top-right': 45, right: 90, 'bottom-right': 135, bottom: 180,
  'bottom-left': -135, left: -90, 'top-left': -45,
};

export interface ParseResult {
  options: AttachOptions;
  /** Human-readable problems (unknown preset, unreadable number…), for console warnings. */
  warnings: string[];
}

/**
 * Parse one config value. Accepts plain numbers ("8", "0.4"), units that match
 * the setting ("8px", "45deg", "40%" for 0–1 settings) and a few words
 * ("subtle", "strong", "none", "top-left").
 */
export function parseConfigValue(key: ConfigKey, raw: string): number | undefined {
  const text = raw.trim().toLowerCase();
  if (!text) return undefined;
  const spec = CONFIG_SPEC.find((s) => s.key === key)!;
  if (spec.kind === 'unit' && text in UNIT_WORDS) return UNIT_WORDS[text];
  if (spec.kind === 'deg' && text in LIGHT_WORDS) return LIGHT_WORDS[text];
  const m = /^(-?\d*\.?\d+)\s*(px|deg|%)?$/.exec(text);
  if (!m) return undefined;
  let v = Number(m[1]);
  if (m[2] === '%') v /= 100;
  return normalizeConfigValue(key, v);
}

/**
 * Read all rmx-refract-* settings through `get(name)`, which returns the
 * attribute's text or null when absent. `name` is the full attribute name.
 */
export function parseAttributes(get: (name: string) => string | null): ParseResult {
  const warnings: string[] = [];
  const options: AttachOptions = {};

  const preset = get(PREFIX)?.trim().toLowerCase();
  if (preset) {
    if (isPresetName(preset)) options.preset = preset;
    else warnings.push(`Unknown preset "${preset}", using "panel".`);
  }

  for (const spec of CONFIG_SPEC) {
    const raw = get(`${PREFIX}-${spec.key}`);
    if (raw === null) continue;
    const v = parseConfigValue(spec.key, raw);
    if (v === undefined) warnings.push(`Can't read ${PREFIX}-${spec.key}="${raw}" (${describe(spec.kind)}).`);
    else (options as GlassConfig)[spec.key] = v;
  }

  const tint = get(`${PREFIX}-tint`)?.trim();
  if (tint) options.tint = tint;

  const theme = get(`${PREFIX}-theme`)?.trim().toLowerCase();
  if (theme === 'light' || theme === 'dark') options.theme = theme;
  else if (theme && theme !== 'auto') warnings.push(`${PREFIX}-theme should be auto, light or dark.`);

  const tier = get(`${PREFIX}-tier`)?.trim().toLowerCase();
  if (tier === 'full' || tier === 'fallback') options.tier = tier;
  else if (tier && tier !== 'auto') warnings.push(`${PREFIX}-tier should be auto, full or fallback.`);

  return { options, warnings };
}

function describe(kind: 'px' | 'unit' | 'deg'): string {
  if (kind === 'px') return 'a whole number of px, like 8';
  if (kind === 'deg') return 'degrees like -45, or a side like top-left';
  return 'a number from 0 to 1, like 0.4';
}

/** Getter for an element: `rmx-refract-*`, falling back to the valid-HTML `data-rmx-refract-*`. */
export function elementGetter(el: Element): (name: string) => string | null {
  return (name) => el.getAttribute(name) ?? el.getAttribute(`data-${name}`);
}
