/**
 * Image comparison: reference (Apple) vs ours, restricted to the region
 * around the glass and split into regions so the numbers say *what* is off.
 */
import { roundedRectSdf } from '@remenex/refract-core';
import { cropOf, radiusOf, type Device, type Scene } from '../src/scene';

export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray | Buffer;
}

export type RegionName = 'all' | 'edge' | 'interior' | 'shadow';

export interface RegionScore {
  /** Structural similarity on luma, 1 = identical. */
  ssim: number;
  /** Mean CIEDE2000 colour difference, 0 = identical, ~2 = just noticeable. */
  deltaE: number;
  /** Fraction of pixels with ΔE > 5 (clearly visible difference). */
  mismatch: number;
  pixels: number;
}

export interface SceneScore {
  sceneId: string;
  /** 0–100 summary: equal parts structure (SSIM) and colour (ΔE), edge band weighted like the whole. */
  score: number;
  regions: Record<RegionName, RegionScore>;
  /** Crop in points used for scoring. */
  crop: { x: number; y: number; width: number; height: number };
}

/** Width of the edge band (each side of the outline), in points. */
export const EDGE_BAND = 14;

// ---- colour ----------------------------------------------------------------

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE2000(a: [number, number, number], b: [number, number, number]): number {
  const [L1, a1, b1] = a;
  const [L2, a2, b2] = b;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h = (bb: number, ap: number): number => {
    if (bb === 0 && ap === 0) return 0;
    const v = Math.atan2(bb, ap) / rad;
    return v < 0 ? v + 360 : v;
  };
  const h1p = h(b1, a1p);
  const h2p = h(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
    else hbp = (h1p + h2p) / 2;
  }
  const T =
    1 -
    0.17 * Math.cos((hbp - 30) * rad) +
    0.24 * Math.cos(2 * hbp * rad) +
    0.32 * Math.cos((3 * hbp + 6) * rad) -
    0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh),
  );
}

// ---- comparison ------------------------------------------------------------

interface Prepared {
  /** Crop in device pixels. */
  px: { x: number; y: number; w: number; h: number };
  region: Uint8Array; // 0 none, 1 edge, 2 interior, 3 shadow
  dE: Float32Array;
  lumaRef: Float32Array;
  lumaOurs: Float32Array;
}

const REGION_CODE: Record<Exclude<RegionName, 'all'>, number> = { edge: 1, interior: 2, shadow: 3 };

function prepare(ref: Rgba, ours: Rgba, scene: Scene, device: Device): Prepared {
  if (ref.width !== ours.width || ref.height !== ours.height) {
    throw new Error(
      `Size mismatch: reference ${ref.width}×${ref.height}, ours ${ours.width}×${ours.height}`,
    );
  }
  const s = device.scale;
  const c = cropOf(scene, device);
  const px = { x: Math.round(c.x * s), y: Math.round(c.y * s), w: Math.round(c.width * s), h: Math.round(c.height * s) };
  const n = px.w * px.h;
  const region = new Uint8Array(n);
  const dE = new Float32Array(n);
  const lumaRef = new Float32Array(n);
  const lumaOurs = new Float32Array(n);
  const g = scene.glass;
  const shape = { width: g.width, height: g.height, radius: radiusOf(g) };

  for (let y = 0; y < px.h; y++) {
    for (let x = 0; x < px.w; x++) {
      const k = y * px.w + x;
      const gx = px.x + x;
      const gy = px.y + y;
      const i = (gy * ref.width + gx) * 4;
      const r1 = ref.data[i]!, g1 = ref.data[i + 1]!, b1 = ref.data[i + 2]!;
      const r2 = ours.data[i]!, g2 = ours.data[i + 1]!, b2 = ours.data[i + 2]!;
      dE[k] = deltaE2000(rgbToLab(r1, g1, b1), rgbToLab(r2, g2, b2));
      lumaRef[k] = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;
      lumaOurs[k] = 0.299 * r2 + 0.587 * g2 + 0.114 * b2;
      const d = roundedRectSdf((gx + 0.5) / s - g.x, (gy + 0.5) / s - g.y, shape).d;
      region[k] = Math.abs(d) <= EDGE_BAND / 2 || (d < 0 && -d <= EDGE_BAND) ? 1 : d < 0 ? 2 : 3;
    }
  }
  return { px, region, dE, lumaRef, lumaOurs };
}

function ssimBlocks(p: Prepared, code: number | null): number {
  const B = 8;
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let sum = 0;
  let count = 0;
  for (let by = 0; by + B <= p.px.h; by += 4) {
    for (let bx = 0; bx + B <= p.px.w; bx += 4) {
      const centre = (by + B / 2) * p.px.w + bx + B / 2;
      if (code !== null && p.region[centre] !== code) continue;
      let ma = 0, mb = 0;
      for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
        const k = (by + y) * p.px.w + bx + x;
        ma += p.lumaRef[k]!;
        mb += p.lumaOurs[k]!;
      }
      ma /= B * B;
      mb /= B * B;
      let va = 0, vb = 0, cov = 0;
      for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
        const k = (by + y) * p.px.w + bx + x;
        const da = p.lumaRef[k]! - ma;
        const db = p.lumaOurs[k]! - mb;
        va += da * da;
        vb += db * db;
        cov += da * db;
      }
      const N = B * B - 1;
      va /= N;
      vb /= N;
      cov /= N;
      sum += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
      count++;
    }
  }
  return count ? sum / count : 1;
}

function regionScore(p: Prepared, code: number | null): RegionScore {
  let total = 0, mism = 0, pixels = 0;
  for (let k = 0; k < p.dE.length; k++) {
    if (code !== null && p.region[k] !== code) continue;
    const v = p.dE[k]!;
    total += v;
    if (v > 5) mism++;
    pixels++;
  }
  return {
    ssim: ssimBlocks(p, code),
    deltaE: pixels ? total / pixels : 0,
    mismatch: pixels ? mism / pixels : 0,
    pixels,
  };
}

export function compare(ref: Rgba, ours: Rgba, scene: Scene, device: Device): {
  score: SceneScore;
  heatmap: Rgba;
} {
  const p = prepare(ref, ours, scene, device);
  const regions = {
    all: regionScore(p, null),
    edge: regionScore(p, REGION_CODE.edge),
    interior: regionScore(p, REGION_CODE.interior),
    shadow: regionScore(p, REGION_CODE.shadow),
  };
  // The edge band carries as much weight as the whole area: artifacts and rim
  // problems live in a thin strip that a plain average would hide.
  const mix = (f: (r: RegionScore) => number): number => 0.5 * f(regions.all) + 0.5 * f(regions.edge);
  const score =
    100 * (0.5 * Math.max(0, mix((r) => r.ssim)) + 0.5 * Math.max(0, mix((r) => 1 - r.deltaE / 20)));
  return {
    score: { sceneId: scene.id, score, regions, crop: cropOf(scene, device) },
    heatmap: heatmap(p, ref),
  };
}

/** Dimmed grey reference with ΔE painted on top (yellow → red → magenta). */
function heatmap(p: Prepared, ref: Rgba): Rgba {
  const out = new Uint8ClampedArray(p.px.w * p.px.h * 4);
  for (let k = 0; k < p.dE.length; k++) {
    const grey = p.lumaRef[k]! * 0.35;
    const t = Math.min(p.dE[k]! / 20, 1);
    const o = k * 4;
    if (t < 0.05) {
      out[o] = out[o + 1] = out[o + 2] = grey;
    } else {
      out[o] = grey * (1 - t) + 255 * t;
      out[o + 1] = grey * (1 - t) + 255 * t * (1 - t) * 2;
      out[o + 2] = grey * (1 - t) + 255 * Math.max(0, t - 0.6) * 2.5;
    }
    out[o + 3] = 255;
  }
  void ref;
  return { width: p.px.w, height: p.px.h, data: out };
}

export function crop(img: Rgba, x: number, y: number, w: number, h: number): Rgba {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const sy = Math.min(Math.max(y + row, 0), img.height - 1);
    for (let col = 0; col < w; col++) {
      const sx = Math.min(Math.max(x + col, 0), img.width - 1);
      const si = (sy * img.width + sx) * 4;
      const di = (row * w + col) * 4;
      out[di] = img.data[si]!;
      out[di + 1] = img.data[si + 1]!;
      out[di + 2] = img.data[si + 2]!;
      out[di + 3] = img.data[si + 3]!;
    }
  }
  return { width: w, height: h, data: out };
}
