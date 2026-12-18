import { describe, expect, it } from 'vitest';
import { FIGMA_MAP, figmaToAttributes, figmaToOptions, findGlassBox, shade, unit, type FigmaGlass } from './figma';

// Plain 1:1 mapping, to test the mechanics apart from the calibrated factors.
const ONE = { ...FIGMA_MAP, rimPerIntensity: 1, bendPerRefraction: 1, edgePerDepth: 1, dispersionPerDispersion: 1, fillShade: 1 };

const DEFAULTS: FigmaGlass = {
  lightAngle: -45,
  lightIntensity: 80,
  refraction: 80,
  depth: 20,
  dispersion: 50,
  frost: 4,
  splay: 0,
  cornerRadius: 32,
  cornerSmoothing: 60,
};

describe('Figma glass → ReFract', () => {
  it('reads 0–1 and 0–100 % alike', () => {
    expect(unit(80)).toBe(0.8);
    expect(unit(0.8)).toBe(0.8);
    expect(unit(150)).toBe(1);
    expect(unit(undefined)).toBe(0);
  });

  it("maps Figma's defaults onto our settings", () => {
    const o = figmaToOptions(DEFAULTS, ONE);
    expect(o).toMatchObject({ preset: 'clear', light: -45, rim: 0.8, bend: 0.8, edge: 20, dispersion: 0.5, blur: 2, shadow: 0 });
    expect(o.cornerSmoothing).toBe(0.6);
    expect(o.tint).toBeNull();
    expect(o.params?.tintAmount).toBe(0);
  });

  it('turns the frame fill into tint and frost', () => {
    const o = figmaToOptions({ ...DEFAULTS, fill: '#0055ff', fillOpacity: 30 }, ONE);
    expect(o.tint).toBe('#0055ff');
    expect(o.params?.tintAmount).toBe(0.3);
    expect(figmaToAttributes({ ...DEFAULTS, fill: '#0055ff', fillOpacity: 30 }, ONE)).toContain('rmx-refract-tint="#0055ff"');
  });

  it("darkens the fill the way Figma's glass shows it", () => {
    expect(shade('#ffffff', 0.85)).toBe('#d9d9d9');
    expect(shade('#fff', 0.5)).toBe('#808080');
    expect(shade('red', 0.5)).toBe('red');
    expect(figmaToOptions({ ...DEFAULTS, fill: '#ffffff', fillOpacity: 40 }).tint).toBe('#d9d9d9');
  });

  it('finds the glass from the difference between the two exports', () => {
    const w = 200, h = 120, scale = 2;
    const bg = { width: w, height: h, data: new Uint8Array(w * h * 4).fill(200) };
    const glass = { width: w, height: h, data: bg.data.slice() };
    // Glass at (20, 10) size 60×40 in Figma units = (40, 20) 120×80 px at 2×.
    for (let y = 20; y < 100; y++) for (let x = 40; x < 160; x++) glass.data[(y * w + x) * 4] = 90;
    // A few stray pixels elsewhere must not stretch the box.
    glass.data[(5 * w + 5) * 4] = 0;
    expect(findGlassBox(bg, glass, scale)).toEqual({ x: 20, y: 10, width: 60, height: 40 });
    expect(findGlassBox(bg, bg, scale)).toBeNull();
  });
});
