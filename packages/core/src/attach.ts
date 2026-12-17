import { buildLensMaps, outlinePath, smoothCorner, type Shape } from './lens.ts';
import { applyAccessibility, readAccessibility, watchAccessibility } from './accessibility.ts';
import { resolveParams, type AttachOptions, type GlassParams, type Theme, type Tier } from './params.ts';

export interface RefractInstance {
  update(options: AttachOptions): void;
  destroy(): void;
  /** Resolves after the current filter has been (re)built. Useful for tests and screenshots. */
  ready(): Promise<void>;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_PROPS = [
  'backdrop-filter',
  '-webkit-backdrop-filter',
  'background-color',
  'box-shadow',
  'background-image',
  'background-size',
  'background-repeat',
  'background-position',
] as const;

let uid = 0;
let defs: SVGDefsElement | null = null;
const mapCache = new Map<string, { disp: string; spec: string; gloss: string | null; max: number }>();

function getDefs(doc: Document): SVGDefsElement {
  if (defs && defs.isConnected) return defs;
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  defs = doc.createElementNS(SVG_NS, 'defs');
  svg.appendChild(defs);
  doc.body.appendChild(svg);
  return defs;
}

function toDataUrl(doc: Document, w: number, h: number, data: Uint8ClampedArray): string {
  const canvas = doc.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ReFract: 2D canvas unavailable');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  return canvas.toDataURL('image/png');
}

function readRadius(el: HTMLElement, w: number, h: number): number {
  const raw = getComputedStyle(el).borderTopLeftRadius;
  const first = raw.split(' ')[0] ?? '0';
  const n = parseFloat(first);
  if (Number.isNaN(n)) return 0;
  const r = first.endsWith('%') ? (n / 100) * Math.min(w, h) : n;
  return Math.min(r, w / 2, h / 2);
}

function el<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function buildFilter(
  doc: Document,
  id: string,
  shape: Shape,
  p: GlassParams,
  dpr: number,
): SVGFilterElement {
  const w = shape.width;
  const h = shape.height;
  const key = [w, h, dpr, shape.radius, p.bezel, p.refraction, p.profile, p.rimAngle, p.rimSharpness, p.rimWidth, p.rimDirection, p.gloss > 0, shape.exponent ?? 2].join('|');
  let maps = mapCache.get(key);
  if (!maps) {
    const m = buildLensMaps(shape, p, dpr);
    maps = {
      disp: toDataUrl(doc, m.width, m.height, m.displacement),
      spec: toDataUrl(doc, m.width, m.height, m.specular),
      gloss: m.gloss ? toDataUrl(doc, m.width, m.height, m.gloss) : null,
      max: m.maxDisplacement,
    };
    if (mapCache.size > 64) mapCache.clear();
    mapCache.set(key, maps);
  }

  const filter = el(doc, 'filter', {
    id,
    x: 0,
    y: 0,
    width: w,
    height: h,
    filterUnits: 'userSpaceOnUse',
    primitiveUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  });
  const add = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
    children: [keyof SVGElementTagNameMap, Record<string, string | number>][] = [],
  ): void => {
    const node = el(doc, tag, attrs);
    for (const [ct, ca] of children) node.appendChild(el(doc, ct, ca));
    filter.appendChild(node);
  };
  const rgb = (attrs: Record<string, string | number>): [keyof SVGElementTagNameMap, Record<string, string | number>][] =>
    (['feFuncR', 'feFuncG', 'feFuncB'] as const).map((f) => [f, attrs]);

  // The frost (blur) is done by CSS before this filter: Chromium's CSS blur
  // samples past the element edge, the SVG one would smear the edge row inward.
  add('feImage', { href: maps.disp, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'map' });
  // The blurred backdrop can be partly transparent near the edges; recombining
  // split channels would turn that into a dark band. Make it opaque first.
  add('feComponentTransfer', { in: 'SourceGraphic', result: 'src' }, [['feFuncA', { type: 'linear', slope: 0, intercept: 1 }]]);

  const scale = 2 * maps.max * Math.sign(p.refraction || 1);
  if (p.chromatic > 0) {
    const spread = p.chromatic * 0.25;
    const channels: [string, number, string][] = [
      ['r', 1 + spread, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0'],
      ['g', 1, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0'],
      ['b', 1 - spread, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'],
    ];
    for (const [c, mult, matrix] of channels) {
      add('feDisplacementMap', { in: 'src', in2: 'map', scale: scale * mult, xChannelSelector: 'R', yChannelSelector: 'G', result: `d${c}` });
      add('feColorMatrix', { in: `d${c}`, type: 'matrix', values: matrix, result: c });
    }
    add('feComposite', { in: 'r', in2: 'g', operator: 'arithmetic', k2: 1, k3: 1, result: 'rg' });
    add('feComposite', { in: 'rg', in2: 'b', operator: 'arithmetic', k2: 1, k3: 1, result: 'refr' });
  } else {
    add('feDisplacementMap', { in: 'src', in2: 'map', scale, xChannelSelector: 'R', yChannelSelector: 'G', result: 'refr' });
  }

  add('feColorMatrix', { in: 'refr', type: 'saturate', values: p.saturation, result: 'sat' });
  add('feComponentTransfer', { in: 'sat', result: p.ambient > 0 ? 'lit0' : 'lit' }, rgb({ type: 'linear', slope: p.brightness }));
  if (p.ambient > 0) {
    // Ambient: a very wide, soft average of the backdrop's colours mixed in, so
    // dark/empty areas of the glass pick up the surrounding hues (Apple's dark
    // glass reads warm brown over colourful content, never flat black).
    const r = Math.max(8, Math.min(w, h) / 3);
    add('feGaussianBlur', { in: 'lit0', stdDeviation: r, result: 'ambBlur' });
    // Edges blur in transparency; forcing alpha to 1 leaves the true average colour.
    add('feComponentTransfer', { in: 'ambBlur', result: 'ambOpaque' }, [['feFuncA', { type: 'linear', slope: 0, intercept: 1 }]]);
    // Averaging washes colour out; push it back so the wash stays a hue, not grey.
    add('feColorMatrix', { in: 'ambOpaque', type: 'saturate', values: 2, result: 'amb' });
    add('feComposite', { in: 'lit0', in2: 'amb', operator: 'arithmetic', k2: 1 - p.ambient, k3: p.ambient, result: 'lit' });
  }

  // Rim: the backdrop's own colour, made vivid and lifted toward white, along a thin line.
  add('feImage', { href: maps.spec, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'spec' });
  add('feColorMatrix', { in: 'lit', type: 'saturate', values: 2.2, result: 'vivid' });
  add('feComponentTransfer', { in: 'vivid', result: 'rimcol' }, rgb({ type: 'linear', slope: 1 - p.rimWhite, intercept: p.rimWhite }));
  // Light adds: the rim brightens what is under it rather than painting over it.
  add('feComposite', { in: 'rimcol', in2: 'spec', operator: 'in', result: 'rimmask' });
  add('feComposite', { in: 'lit', in2: 'rimmask', operator: 'arithmetic', k2: 1, k3: p.rim, result: 'rimmed' });
  // Gloss: soft white band inside the bezel, added on top like the rim.
  if (maps.gloss && p.gloss > 0) {
    add('feImage', { href: maps.gloss, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'glossmap' });
    add('feComposite', { in: 'rimmed', in2: 'glossmap', operator: 'arithmetic', k2: 1, k3: p.gloss });
  }
  return filter;
}

/**
 * Apple frosts small glass less than large glass (measured: a 64pt-tall
 * capsule matches ~0.62 of the frost a 200pt panel needs). tintAmount is
 * calibrated for a ~200px short side; scale it gently with the element's size.
 */
export function frostScale(width: number, height: number): number {
  const m = Math.min(width, height);
  if (!(m > 0)) return 1;
  return Math.min(1.05, Math.max(0.75, 0.886 + 0.1 * Math.log(m / 64)));
}

/**
 * Apple's bend zone narrows on small glass (measured: 19.5pt on a 200pt-tall
 * panel, ~15.5pt on a 64pt capsule). `bezel` is calibrated for ~200px.
 */
export function bezelScale(width: number, height: number): number {
  const m = Math.min(width, height);
  if (!(m > 0)) return 1;
  return Math.min(1.1, Math.max(0.6, 0.79 + 0.1845 * Math.log(m / 64)));
}

function surfaceStyles(
  p: GlassParams,
  theme: Theme,
  tier: Tier,
  width: number,
  height: number,
  opaque = false,
  shape?: Shape,
): Record<string, string> {
  const dark = theme === 'dark';
  const shadows: string[] = [];
  // Continuous (squircle) corners are clipped by a corner helper, which cuts
  // box-shadow lines off in the corners. There, thin lines are drawn as an SVG
  // that follows the exact outline instead.
  const smooth = !!shape && Math.abs((shape.exponent ?? 2) - 2) > 1e-3 && shape.radius > 0;
  const svg: string[] = [];
  const defsSvg: string[] = [];
  if (p.shadowOpacity > 0) {
    shadows.push(`0 ${p.shadowY}px ${p.shadowBlur}px rgba(0,0,0,${p.shadowOpacity.toFixed(3)})`);
  }
  // In the fallback a white edge band would wash out a chosen tint colour.
  if (p.glow > 0 && !(tier === 'fallback' && p.tint)) {
    const g = Math.min(1, (dark ? 0.18 : 0.35) * p.glow);
    const b = Math.max(p.bezel, 6);
    // Fallback: a solid core along the edge before the fade, standing in for the
    // bent edge zone that hides whatever crosses the edge in the full tier.
    const spread = tier === 'fallback' ? `${(b * 0.3).toFixed(1)}px ` : '';
    shadows.push(`inset 0 0 ${b}px ${spread}rgba(255,255,255,${g.toFixed(3)})`);
  }
  if (tier === 'fallback' && p.rim > 0) {
    // Fallback has no specular map: draw the rim as thin inset lines. Brightest
    // on the side facing the light, the opposite side by rimDirection
    // (0 = as bright, 1 = none), plus a faint line all the way round.
    const r = p.rim;
    const rad = (p.rimAngle * Math.PI) / 180;
    const w = Math.max(0.5, p.rimWidth);
    const ox = Math.sin(rad) * w;
    const oy = -Math.cos(rad) * w;
    const back = Math.max(0, 1 - p.rimDirection);
    if (smooth && shape) {
      // Same look as the shadows below: bright on the light side, `back` on the
      // far side, a faint line between, as one gradient stroke along the outline.
      const a = (v: number): string => Math.min(1, v).toFixed(3);
      const sx = Math.sin(rad);
      const sy = -Math.cos(rad);
      defsSvg.push(
        `<linearGradient id="r" x1="${(0.5 + 0.5 * sx).toFixed(3)}" y1="${(0.5 + 0.5 * sy).toFixed(3)}" x2="${(0.5 - 0.5 * sx).toFixed(3)}" y2="${(0.5 - 0.5 * sy).toFixed(3)}">` +
          `<stop offset="0" stop-color="#fff" stop-opacity="${a(0.85 * r)}"/>` +
          `<stop offset="0.5" stop-color="#fff" stop-opacity="${a(0.25 * r)}"/>` +
          `<stop offset="1" stop-color="#fff" stop-opacity="${a((0.25 + 0.45 * back) * r)}"/></linearGradient>`,
      );
      svg.push(`<path d="${outlinePath(shape, w / 2)}" fill="none" stroke="url(#r)" stroke-width="${w}"/>`);
    } else {
      shadows.push(`inset ${(-ox).toFixed(2)}px ${(-oy).toFixed(2)}px 0.5px rgba(255,255,255,${(0.6 * r).toFixed(3)})`);
      if (back > 0) shadows.push(`inset ${ox.toFixed(2)}px ${oy.toFixed(2)}px 0.5px rgba(255,255,255,${(0.45 * r * back).toFixed(3)})`);
      shadows.push(`inset 0 0 0 0.5px rgba(255,255,255,${(0.25 * r).toFixed(3)})`);
    }
  }
  if (tier === 'fallback' && p.gloss > 0) {
    // Fallback gloss: a soft light-side inner highlight.
    const rad = (p.rimAngle * Math.PI) / 180;
    const off = Math.max(p.bezel, 6) * 0.35;
    const g = (dark ? 0.2 : 0.35) * Math.min(p.gloss, 1.5);
    shadows.push(`inset ${(-Math.sin(rad) * off).toFixed(2)}px ${(Math.cos(rad) * off).toFixed(2)}px ${(off * 1.6).toFixed(1)}px -${(off * 0.6).toFixed(1)}px rgba(255,255,255,${g.toFixed(3)})`);
  }
  const tint = p.tint ?? (dark ? 'rgb(30,30,30)' : 'rgb(255,255,255)');
  if (tier === 'fallback' && p.farFrost > 0) {
    // Fallback: thicker frost on the edge away from the light, in the glass's
    // own colour, where the bend would cover what sits under that edge.
    const rad = (p.rimAngle * Math.PI) / 180;
    const b = Math.max(p.bezel, 6);
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const frost = (f: number): string => `color-mix(in srgb, ${tint} ${(Math.min(1, f) * 100).toFixed(1)}%, transparent)`;
    // Two layers: a tight, nearly solid strip right at the edge (where text
    // under the edge shows most), and a wide soft fade further in.
    const near = b * 0.45;
    const far = b * 0.9;
    shadows.push(
      `inset ${(dx * near).toFixed(2)}px ${(dy * near).toFixed(2)}px ${(b * 0.5).toFixed(1)}px ${frost(p.farFrost)}`,
      `inset ${(dx * far).toFixed(2)}px ${(dy * far).toFixed(2)}px ${(b * 1.5).toFixed(1)}px ${frost(p.farFrost * 0.7)}`,
    );
  }
  // Only the default frost adapts to size; a chosen tint colour stays as set.
  // (Accessibility asks for opaque glass: then size never thins it out.)
  const amount = p.tint || opaque ? p.tintAmount : Math.min(1, p.tintAmount * frostScale(width, height));
  if (p.outline > 0) {
    const line = dark ? `rgba(255,255,255,${(0.55 * p.outline).toFixed(3)})` : `rgba(0,0,0,${(0.4 * p.outline).toFixed(3)})`;
    if (smooth && shape) svg.push(`<path d="${outlinePath(shape, 0.5)}" fill="none" stroke="${line}" stroke-width="1"/>`);
    else shadows.unshift(`inset 0 0 0 1px ${line}`);
  }
  const out: Record<string, string> = {
    'background-color': `color-mix(in srgb, ${tint} ${(amount * 100).toFixed(1)}%, transparent)`,
    'box-shadow': shadows.join(', ') || 'none',
  };
  if (svg.length && shape) {
    const doc =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${shape.width}" height="${shape.height}" viewBox="0 0 ${shape.width} ${shape.height}" preserveAspectRatio="none">` +
      (defsSvg.length ? `<defs>${defsSvg.join('')}</defs>` : '') +
      svg.join('') +
      '</svg>';
    out['--rmx-refract-lines'] = `url("data:image/svg+xml,${encodeURIComponent(doc)}")`;
  }
  return out;
}

/**
 * Turn an element into liquid glass. Shape, size and radius come from the
 * element's own styles. Touches the DOM only when called (SSR-safe import).
 */
export function attach(element: HTMLElement, options: AttachOptions = {}): RefractInstance {
  const doc = element.ownerDocument;
  const id = `rmx-refract-${++uid}`;
  const saved = new Map<string, string>();
  for (const prop of STYLE_PROPS) saved.set(prop, element.style.getPropertyValue(prop));
  // The designer's own background layers, kept under the SVG lines layer.
  const cs = doc.defaultView?.getComputedStyle(element);
  const baseBg = {
    image: cs?.backgroundImage ?? 'none',
    size: cs?.backgroundSize ?? 'auto',
    repeat: cs?.backgroundRepeat ?? 'repeat',
    position: cs?.backgroundPosition ?? '0% 0%',
  };

  let opts: AttachOptions = { ...options };
  let filterEl: SVGFilterElement | null = null;
  let frame = 0;
  let pending: Promise<void> = Promise.resolve();
  let resolvePending: (() => void) | null = null;
  // Shape comes from the element's own styles; the library never restyles it.
  // `cornerSmoothing` only tells the lens that the corners are drawn smoothed
  // by something else (e.g. a squircle helper), so the maps match that outline.
  const cornerShape = (width: number, height: number): Shape => {
    const r = opts.cornerRadius ?? readRadius(element, width, height);
    const c = smoothCorner(r, opts.cornerSmoothing ?? 0, width, height);
    return { width, height, radius: c.radius, exponent: c.exponent };
  };

  const render = (): void => {
    frame = 0;
    const tier: Tier = opts.tier ?? 'full';
    const theme: Theme = opts.theme ?? 'light';
    const prefs = readAccessibility(doc.defaultView, opts.accessibility);
    const p0 = applyAccessibility(resolveParams(opts, theme), prefs, theme);
    const rect = element.getBoundingClientRect();
    // getBoundingClientRect includes transforms; offsetWidth is layout size.
    const width = element.offsetWidth || rect.width;
    const height = element.offsetHeight || rect.height;
    const p: GlassParams = { ...p0, bezel: p0.bezel * bezelScale(width, height) };

    const opaque = prefs.reduceTransparency || prefs.increaseContrast;
    const shape = cornerShape(width, height);
    const { '--rmx-refract-lines': lines, ...styles } = surfaceStyles(p, theme, tier, width, height, opaque, shape);
    for (const [k, v] of Object.entries(styles)) element.style.setProperty(k, v);
    if (lines) {
      const keep = baseBg.image !== 'none';
      element.style.setProperty('background-image', keep ? `${lines}, ${baseBg.image}` : lines);
      element.style.setProperty('background-size', keep ? `100% 100%, ${baseBg.size}` : '100% 100%');
      element.style.setProperty('background-repeat', keep ? `no-repeat, ${baseBg.repeat}` : 'no-repeat');
      element.style.setProperty('background-position', keep ? `0 0, ${baseBg.position}` : '0 0');
    } else {
      for (const k of ['background-image', 'background-size', 'background-repeat', 'background-position'] as const) {
        const v = saved.get(k);
        if (v) element.style.setProperty(k, v);
        else element.style.removeProperty(k);
      }
    }
    const css = `blur(${p.blur}px) saturate(${p.saturation}) brightness(${p.brightness})`;
    if (tier === 'full' && width > 0 && height > 0) {
      const dpr = Math.min(3, Math.max(1, doc.defaultView?.devicePixelRatio ?? 1));
      const next = buildFilter(doc, id, shape, p, dpr);
      if (filterEl) filterEl.replaceWith(next);
      else getDefs(doc).appendChild(next);
      filterEl = next;
      element.style.setProperty('backdrop-filter', `blur(${p.blur}px) url(#${id})`);
      element.style.setProperty('-webkit-backdrop-filter', css);
    } else {
      filterEl?.remove();
      filterEl = null;
      element.style.setProperty('backdrop-filter', css);
      element.style.setProperty('-webkit-backdrop-filter', css);
    }
    resolvePending?.();
    resolvePending = null;
  };

  const schedule = (): void => {
    if (!resolvePending) pending = new Promise((r) => (resolvePending = r));
    if (!frame) frame = requestAnimationFrame(render);
  };

  const ro = new ResizeObserver(schedule);
  // Follow the visitor's accessibility settings live (they can change while the page is open).
  const unwatch = watchAccessibility(doc.defaultView, schedule);
  ro.observe(element);
  render();

  return {
    update(next) {
      opts = { ...opts, ...next };
      schedule();
    },
    destroy() {
      ro.disconnect();
      unwatch();
      if (frame) cancelAnimationFrame(frame);
      filterEl?.remove();
      for (const [k, v] of saved) {
        if (v) element.style.setProperty(k, v);
        else element.style.removeProperty(k);
      }
      resolvePending?.();
    },
    ready: () => pending,
  };
}
