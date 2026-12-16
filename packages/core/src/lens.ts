/**
 * Pure lens math: no DOM. Given an element's size and corner radius, produce
 * a displacement field (how far each pixel of the backdrop is shifted) and a
 * specular field (how much light the curved edge catches).
 */

export interface Shape {
  width: number;
  height: number;
  radius: number;
}

export interface LensOptions {
  bezel: number;
  refraction: number;
  profile: number;
  rimAngle: number;
  rimSharpness: number;
  /** Width of the specular rim line, CSS px. */
  rimWidth: number;
  /** 0 = uniform rim, 1 = fully light-directional. */
  rimDirection: number;
  /** Gloss band strength; 0 = no gloss map is built. */
  gloss?: number;
}

/**
 * Signed distance from point (px, py) to a rounded rectangle at origin with
 * the given size. Negative inside. Also returns the outward unit normal.
 */
export function roundedRectSdf(
  px: number,
  py: number,
  shape: Shape,
): { d: number; nx: number; ny: number } {
  const hw = shape.width / 2;
  const hh = shape.height / 2;
  const r = Math.min(shape.radius, hw, hh);
  const x = px - hw;
  const y = py - hh;
  const qx = Math.abs(x) - (hw - r);
  const qy = Math.abs(y) - (hh - r);
  const sx = Math.sign(x) || 1;
  const sy = Math.sign(y) || 1;

  if (qx > 0 && qy > 0) {
    // Corner region: distance to the arc.
    const len = Math.hypot(qx, qy);
    return { d: len - r, nx: (qx / len) * sx, ny: (qy / len) * sy };
  }
  // Straight edge region: nearest side wins.
  if (qx > qy) return { d: qx - r, nx: sx, ny: 0 };
  return { d: qy - r, nx: 0, ny: sy };
}

/** Surface height at normalised depth t (0 = rim, 1 = where the flat top begins). */
export function surfaceHeight(t: number, profile: number): number {
  const c = Math.min(Math.max(t, 0), 1);
  return Math.pow(1 - Math.pow(1 - c, profile), 1 / profile);
}

const IOR = 1.5;

/**
 * Lateral shift of a ray passing through the surface at depth t, relative to
 * its maximum over t ∈ [0, 1]. Snell's law on the surface normal.
 */
export function refractionCurve(t: number, profile: number): number {
  return refractRaw(t, profile) / maxRefract(profile);
}

function refractRaw(t: number, profile: number): number {
  const eps = 1e-3;
  const a = Math.max(t - eps, 0);
  const b = Math.min(t + eps, 1);
  const slope = (surfaceHeight(b, profile) - surfaceHeight(a, profile)) / (b - a);
  const theta = Math.atan(slope); // surface tilt
  const thetaR = Math.asin(Math.sin(theta) / IOR);
  return Math.tan(theta - thetaR);
}

const maxCache = new Map<number, number>();
function maxRefract(profile: number): number {
  const hit = maxCache.get(profile);
  if (hit !== undefined) return hit;
  let m = 1e-6;
  for (let i = 0; i <= 200; i++) m = Math.max(m, refractRaw(i / 200, profile));
  maxCache.set(profile, m);
  return m;
}

export interface LensMaps {
  /** Map size in pixels (= CSS size × scale). */
  width: number;
  height: number;
  /** RGBA. R/G encode x/y displacement around 128; B unused; A = 255. */
  displacement: Uint8ClampedArray;
  /** RGBA. White with alpha = specular (rim) intensity. */
  specular: Uint8ClampedArray;
  /**
   * RGBA, white with alpha = gloss intensity: a soft highlight band inside the
   * bezel, strongest on the side facing the light and weaker opposite it
   * (light passing through a glass bead). Null when gloss is off.
   */
  gloss: Uint8ClampedArray | null;
  /** Largest absolute displacement encoded, in CSS px. feDisplacementMap scale = 2 × this. */
  maxDisplacement: number;
}

/** Gloss band centre and width, as fractions of the bezel depth. */
const GLOSS_POS = 0.3;
const GLOSS_WIDTH = 0.25;
/** Gloss strength on the side facing away from the light. */
const GLOSS_BACK = 0.55;

/**
 * Build displacement + specular (+ optional gloss) maps.
 * Positive refraction samples *inward* (the curved edge magnifies what is under
 * the glass, like Apple's), which also never reads outside the element.
 * `scale` = map pixels per CSS px (use devicePixelRatio for a crisp rim).
 */
export function buildLensMaps(shape: Shape, opts: LensOptions, scale = 1): LensMaps {
  const w = Math.max(1, Math.round(shape.width * scale));
  const h = Math.max(1, Math.round(shape.height * scale));
  const displacement = new Uint8ClampedArray(w * h * 4);
  const specular = new Uint8ClampedArray(w * h * 4);
  const gloss = (opts.gloss ?? 0) > 0 ? new Uint8ClampedArray(w * h * 4) : null;
  const maxD = Math.max(Math.abs(opts.refraction), 1e-3);
  // A bezel wider than half the shape just means the whole surface is lens.
  const bezel = Math.max(Math.min(opts.bezel, Math.min(shape.width, shape.height) / 2), 1e-3);
  const rimW = Math.max(opts.rimWidth, 0.25);
  const la = (opts.rimAngle * Math.PI) / 180;
  // Light direction (screen space, y down): 0° = from top.
  const lx = Math.sin(la);
  const ly = -Math.cos(la);
  const px = 1 / scale; // one map pixel in CSS px

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const { d, nx, ny } = roundedRectSdf((x + 0.5) * px, (y + 0.5) * px, shape);
      const depth = -d; // CSS px inside the edge
      // Anti-aliased coverage of the outline over one map pixel.
      const cover = Math.min(1, Math.max(0, depth / px + 0.5));
      let dx = 0;
      let dy = 0;
      let spec = 0;
      if (cover > 0 && depth < bezel) {
        const t = Math.max(depth, 0) / bezel;
        const k = refractionCurve(t, opts.profile) * opts.refraction * cover;
        dx = -nx * k;
        dy = -ny * k;
      }
      if (cover > 0 && depth < rimW) {
        // Thin rim line at the outer lip (Apple: 1pt, linear falloff, even all round).
        const facing = nx * lx + ny * ly;
        const lit = 0.25 + 0.75 * Math.max(facing, 0) + 0.4 * Math.max(-facing, 0);
        const dir = 1 - opts.rimDirection + opts.rimDirection * lit;
        const lip = Math.pow(Math.max(0, 1 - Math.max(depth, 0) / rimW), opts.rimSharpness);
        spec = Math.min(1, dir * lip) * cover;
      }
      displacement[i] = 128 + (dx / maxD) * 127;
      displacement[i + 1] = 128 + (dy / maxD) * 127;
      displacement[i + 2] = 128;
      displacement[i + 3] = 255;
      specular[i] = 255;
      specular[i + 1] = 255;
      specular[i + 2] = 255;
      specular[i + 3] = spec * 255;
      if (gloss) {
        let g = 0;
        if (cover > 0 && depth < bezel) {
          const t = Math.max(depth, 0) / bezel;
          const facing = nx * lx + ny * ly;
          const band = Math.exp(-(((t - GLOSS_POS) / GLOSS_WIDTH) ** 2));
          const dir = Math.max(facing, 0) ** 2 + GLOSS_BACK * Math.max(-facing, 0) ** 2;
          g = Math.min(1, band * dir) * cover;
        }
        gloss[i] = 255;
        gloss[i + 1] = 255;
        gloss[i + 2] = 255;
        gloss[i + 3] = g * 255;
      }
    }
  }
  return { width: w, height: h, displacement, specular, gloss, maxDisplacement: maxD };
}
