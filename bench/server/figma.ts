/**
 * Figma comparison: test cases live in bench/figma/<case>/ as
 *   background.png  – the frame's background only (glass layer hidden)
 *   glass.png       – the same frame with the glass layer visible
 *   settings.json   – FigmaCase: Figma's glass settings, export scale, optional box
 * Both PNGs must be exported from the same frame at the same scale.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { decodePng, readPng, ROOT } from './bench';
import { compare, type Rgba, type SceneScore } from './metrics';
import { findGlassBox, FIGMA_MAP, type Box, type FigmaCase, type FigmaMap } from '../src/figma';
import type { Device, Scene } from '../src/scene';

export const FIGMA_DIR = join(ROOT, 'figma');

export interface LoadedCase {
  id: string;
  title: string;
  settings: FigmaCase;
  scale: number;
  box: Box;
  boxFound: boolean;
  background: Rgba;
  figma: Rgba;
  device: Device;
  scene: Scene;
}

const CASE_ID = /^[a-z0-9][a-z0-9-_]*$/i;

export function listCaseIds(): string[] {
  if (!existsSync(FIGMA_DIR)) return [];
  return readdirSync(FIGMA_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && CASE_ID.test(d.name))
    .filter((d) => ['background.png', 'glass.png', 'settings.json'].every((f) => existsSync(join(FIGMA_DIR, d.name, f))))
    .map((d) => d.name)
    .sort();
}

export function loadCase(id: string): LoadedCase {
  if (!CASE_ID.test(id)) throw new Error(`Bad case name: ${id}`);
  const dir = join(FIGMA_DIR, id);
  const settings = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as FigmaCase;
  if (!settings.glass) throw new Error(`${id}/settings.json: missing "glass"`);
  const background = readPng(join(dir, 'background.png'));
  const figma = readPng(join(dir, 'glass.png'));
  if (background.width !== figma.width || background.height !== figma.height) {
    throw new Error(`${id}: background.png and glass.png differ in size (export both from the same frame)`);
  }
  const scale = settings.scale ?? 2;
  const found = settings.box ? null : findGlassBox(background, figma, scale);
  const box = settings.box ?? found;
  if (!box) throw new Error(`${id}: could not find the glass (images identical?). Add "box" to settings.json.`);
  const device: Device = { name: id, width: background.width / scale, height: background.height / scale, scale };
  const scene: Scene = {
    id,
    title: settings.title ?? id,
    background: '',
    appearance: 'light',
    glass: { ...box, radius: settings.glass.cornerRadius, variant: 'clear' },
  };
  return { id, title: scene.title, settings, scale, box, boxFound: !settings.box, background, figma, device, scene };
}

/** Our render of a case, at the export's pixel size and scale. */
export async function renderCase(
  browser: Browser,
  origin: string,
  c: LoadedCase,
  map: Partial<FigmaMap> = {},
  tier: 'full' | 'fallback' = 'full',
): Promise<Rgba> {
  const page = await browser.newPage({
    viewport: { width: Math.ceil(c.device.width), height: Math.ceil(c.device.height) },
    deviceScaleFactor: c.scale,
  });
  try {
    const o = Buffer.from(
      JSON.stringify({ caseId: c.id, width: c.device.width, height: c.device.height, box: c.box, glass: c.settings.glass, map, tier }),
    ).toString('base64url');
    await page.goto(`${origin}/figma-stage.html?o=${o}`);
    await page.waitForFunction(() => (window as unknown as { __refractReady?: boolean }).__refractReady === true, null, {
      timeout: 15000,
    });
    const shot = decodePng(
      await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: c.device.width, height: c.device.height } }),
    );
    if (shot.width !== c.figma.width || shot.height !== c.figma.height) {
      throw new Error(`${c.id}: render is ${shot.width}×${shot.height}, export ${c.figma.width}×${c.figma.height}`);
    }
    return shot;
  } finally {
    await page.close();
  }
}

export function scoreCase(c: LoadedCase, ours: Rgba): { score: SceneScore; heatmap: Rgba } {
  return compare(c.figma, ours, c.scene, c.device);
}

export { FIGMA_MAP };
