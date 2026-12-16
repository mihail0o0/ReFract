import { buildLensMaps, smoothCorner, type Shape } from './lens.ts';
import { resolveParams, type AttachOptions, type GlassParams, type Theme, type Tier } from './params.ts';

export interface RefractInstance {
  update(options: AttachOptions): void;
  destroy(): void;
  /** Resolves after the current filter has been (re)built. Useful for tests and screenshots. */
  ready(): Promise<void>;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_PROPS = [
  'border-radius',
  'corner-shape',
  'backdrop-filter',
  '-webkit-backdrop-filter',
  'background-color',
  'box-shadow',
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

function surfaceStyles(p: GlassParams, theme: Theme, tier: Tier, width: number, height: number): Record<string, string> {
  const dark = theme === 'dark';
  const shadows: string[] = [];
  if (p.shadowOpacity > 0) {
    shadows.push(`0 ${p.shadowY}px ${p.shadowBlur}px rgba(0,0,0,${p.shadowOpacity.toFixed(3)})`);
  }
  if (p.glow > 0) {
    const g = (dark ? 0.18 : 0.35) * p.glow;
    shadows.push(`inset 0 0 ${Math.max(p.bezel, 6)}px rgba(255,255,255,${g.toFixed(3)})`);
  }
  if (tier === 'lite' && p.rim > 0) {
    // Lite tier has no specular map; approximate the rim with thin inset lines.
    const r = p.rim;
    const rad = (p.rimAngle * Math.PI) / 180;
    const ox = Math.sin(rad);
    const oy = -Math.cos(rad);
    shadows.push(`inset ${(-ox * 1.5).toFixed(2)}px ${(-oy * 1.5).toFixed(2)}px 0.5px rgba(255,255,255,${(0.7 * r).toFixed(3)})`);
    shadows.push(`inset ${(ox * 1).toFixed(2)}px ${(oy * 1).toFixed(2)}px 0.5px rgba(255,255,255,${(0.3 * r).toFixed(3)})`);
  }
  if (tier === 'lite' && p.gloss > 0) {
    // Lite gloss: a soft light-side inner highlight.
    const rad = (p.rimAngle * Math.PI) / 180;
    const off = Math.max(p.bezel, 6) * 0.35;
    const g = (dark ? 0.2 : 0.35) * Math.min(p.gloss, 1.5);
    shadows.push(`inset ${(-Math.sin(rad) * off).toFixed(2)}px ${(Math.cos(rad) * off).toFixed(2)}px ${(off * 1.6).toFixed(1)}px -${(off * 0.6).toFixed(1)}px rgba(255,255,255,${g.toFixed(3)})`);
  }
  const tint = p.tint ?? (dark ? 'rgb(30,30,30)' : 'rgb(255,255,255)');
  // Only the default frost adapts to size; a chosen tint colour stays as set.
  const amount = p.tint ? p.tintAmount : Math.min(1, p.tintAmount * frostScale(width, height));
  return {
    'background-color': `color-mix(in srgb, ${tint} ${(amount * 100).toFixed(1)}%, transparent)`,
    'box-shadow': shadows.join(', ') || 'none',
  };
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

  let opts: AttachOptions = { ...options };
  let filterEl: SVGFilterElement | null = null;
  let frame = 0;
  let pending: Promise<void> = Promise.resolve();
  let resolvePending: (() => void) | null = null;
  // Continuous corners: the designer's radius, remembered before we restyle it.
  let designRadius: number | null = null;
  const cornerShapeOk = !!doc.defaultView?.CSS?.supports?.('corner-shape', 'superellipse(2)');
  const restoreCorners = (): void => {
    if (designRadius === null) return;
    for (const prop of ['border-radius', 'corner-shape']) {
      const v = saved.get(prop);
      if (v) element.style.setProperty(prop, v);
      else element.style.removeProperty(prop);
    }
    designRadius = null;
  };
  const cornerShape = (p: GlassParams, width: number, height: number): Shape => {
    const r = designRadius ?? readRadius(element, width, height);
    if (p.smoothing > 0 && cornerShapeOk && width > 0 && height > 0) {
      const c = smoothCorner(r, p.smoothing, width, height);
      if (c.exponent > 2.001) {
        designRadius = r;
        element.style.setProperty('border-radius', `${c.radius.toFixed(2)}px`);
        element.style.setProperty('corner-shape', `superellipse(${Math.log2(c.exponent).toFixed(4)})`);
        return { width, height, radius: c.radius, exponent: c.exponent };
      }
    }
    restoreCorners();
    return { width, height, radius: readRadius(element, width, height) };
  };

  const render = (): void => {
    frame = 0;
    const tier: Tier = opts.tier ?? 'full';
    const theme: Theme = opts.theme ?? 'light';
    const p0 = resolveParams(opts, theme);
    const rect = element.getBoundingClientRect();
    // getBoundingClientRect includes transforms; offsetWidth is layout size.
    const width = element.offsetWidth || rect.width;
    const height = element.offsetHeight || rect.height;
    const p: GlassParams = { ...p0, bezel: p0.bezel * bezelScale(width, height) };

    for (const [k, v] of Object.entries(surfaceStyles(p, theme, tier, width, height))) {
      element.style.setProperty(k, v);
    }

    const shape = cornerShape(p, width, height);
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
  ro.observe(element);
  render();

  return {
    update(next) {
      opts = { ...opts, ...next };
      schedule();
    },
    destroy() {
      ro.disconnect();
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
