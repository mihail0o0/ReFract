/**
 * Node-side bench logic shared by the dev-server API and the CLI scorer:
 * scenes, tuning profiles, headless rendering, scoring, feedback files.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { chromium, type Browser } from 'playwright';
import type { GlassParams } from '@remenex/refract-core';
import { compare, crop, type Rgba, type SceneScore } from './metrics';
import type { Scene, SceneFile } from '../src/scene';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const paths = {
  scenes: join(ROOT, 'scenes/scenes.json'),
  references: join(ROOT, 'references'),
  profiles: join(ROOT, 'profiles'),
  feedback: join(ROOT, 'feedback'),
  report: join(ROOT, 'report'),
};

export function loadScenes(): SceneFile {
  return JSON.parse(readFileSync(paths.scenes, 'utf8')) as SceneFile;
}

export function findScene(id: string): Scene {
  const scene = loadScenes().scenes.find((s) => s.id === id);
  if (!scene) throw new Error(`Unknown scene "${id}"`);
  return scene;
}

export function referencePath(sceneId: string): string {
  return join(paths.references, `${sceneId}.png`);
}

export function hasReference(sceneId: string): boolean {
  return existsSync(referencePath(sceneId));
}

// ---- profiles (tuned params per variant + appearance) ------------------------

export function profileKey(scene: Scene): string {
  return `${scene.glass.variant}-${scene.appearance}`;
}

export function loadProfile(key: string): Partial<GlassParams> {
  const file = join(paths.profiles, `${key}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<GlassParams>) : {};
}

/** Params for the fallback tier: the full profile plus its fallback adjustments. */
export function loadFallbackProfile(key: string): Partial<GlassParams> {
  return { ...loadProfile(key), ...loadProfile(`fallback-${key}`) };
}

export function saveProfile(key: string, params: Partial<GlassParams>): void {
  if (!/^(fallback-)?[a-z]+-[a-z]+$/.test(key)) throw new Error('Bad profile key');
  mkdirSync(paths.profiles, { recursive: true });
  writeFileSync(join(paths.profiles, `${key}.json`), JSON.stringify(params, null, 2) + '\n');
}

// ---- PNG helpers -------------------------------------------------------------

export function readPng(file: string): Rgba {
  const png = PNG.sync.read(readFileSync(file));
  return { width: png.width, height: png.height, data: png.data };
}

export function decodePng(buf: Buffer): Rgba {
  const png = PNG.sync.read(buf);
  return { width: png.width, height: png.height, data: png.data };
}

export function encodePng(img: Rgba): Buffer {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return PNG.sync.write(png);
}

// ---- headless renderer -------------------------------------------------------

let browserPromise: Promise<Browser> | null = null;

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch (err) {
    // On a Mac without Playwright's own Chromium, fall back to installed Google Chrome.
    try {
      return await chromium.launch({ channel: 'chrome' });
    } catch {
      throw err;
    }
  }
}

export function getBrowser(): Promise<Browser> {
  browserPromise ??= launch();
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  if (browserPromise) (await browserPromise).close().catch(() => undefined);
  browserPromise = null;
}

/** Screenshot our render of a scene at device resolution. */
export async function renderOurs(
  origin: string,
  scene: Scene,
  params: Partial<GlassParams>,
  tier: 'full' | 'fallback' = 'full',
): Promise<Rgba> {
  const { device } = loadScenes();
  const browser = await getBrowser();
  const page = await browser.newPage({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.scale,
  });
  try {
    const p = Buffer.from(JSON.stringify(params)).toString('base64url');
    await page.goto(`${origin}/stage.html?scene=${encodeURIComponent(scene.id)}&p=${p}${tier === 'fallback' ? '&tier=fallback' : ''}`);
    await page.waitForFunction(() => (window as unknown as { __refractReady?: boolean }).__refractReady === true, null, {
      timeout: 15000,
    });
    return decodePng(await page.screenshot({ type: 'png' }));
  } finally {
    await page.close();
  }
}

// ---- scoring -----------------------------------------------------------------

export interface ScoreResult {
  score: SceneScore;
  heatmapPng: Buffer;
  oursPng: Buffer;
}

export async function scoreScene(
  origin: string,
  sceneId: string,
  params?: Partial<GlassParams>,
): Promise<ScoreResult> {
  const scene = findScene(sceneId);
  const { device } = loadScenes();
  if (!hasReference(sceneId)) throw new Error(`No reference capture for "${sceneId}" yet`);
  const ref = readPng(referencePath(sceneId));
  const ours = await renderOurs(origin, scene, params ?? loadProfile(profileKey(scene)));
  const { score, heatmap } = compare(ref, ours, scene, device);
  return { score, heatmapPng: encodePng(heatmap), oursPng: encodePng(ours) };
}

// ---- feedback ----------------------------------------------------------------

export interface FeedbackInput {
  sceneId: string;
  /** Marked box in points (scene coordinates). */
  rect: { x: number; y: number; width: number; height: number };
  category: 'refraction' | 'rim' | 'blur' | 'colour' | 'shadow' | 'shape' | 'other';
  note: string;
  params: Partial<GlassParams>;
}

export interface FeedbackItem extends FeedbackInput {
  id: string;
  createdAt: string;
  status: 'open' | 'resolved' | 'wontfix';
  /** Filled in by Claude when addressed. */
  resolution?: string;
}

export async function saveFeedback(origin: string, input: FeedbackInput): Promise<FeedbackItem> {
  const scene = findScene(input.sceneId);
  const { device } = loadScenes();
  const s = device.scale;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const id = `${stamp}-${scene.id}`;
  const dir = join(paths.feedback, id);
  mkdirSync(dir, { recursive: true });

  const pad = 8;
  const x = Math.round((input.rect.x - pad) * s);
  const y = Math.round((input.rect.y - pad) * s);
  const w = Math.round((input.rect.width + 2 * pad) * s);
  const h = Math.round((input.rect.height + 2 * pad) * s);

  const ours = await renderOurs(origin, scene, input.params);
  writeFileSync(join(dir, 'ours.png'), encodePng(crop(ours, x, y, w, h)));
  if (hasReference(scene.id)) {
    const ref = readPng(referencePath(scene.id));
    writeFileSync(join(dir, 'reference.png'), encodePng(crop(ref, x, y, w, h)));
    const sub = { ...scene, glass: { ...scene.glass } };
    // Heatmap for the whole crop, then cut the marked box out of it.
    const { heatmap, score } = compare(ref, ours, sub, device);
    const c = score.crop;
    writeFileSync(
      join(dir, 'diff.png'),
      encodePng(crop(heatmap, x - Math.round(c.x * s), y - Math.round(c.y * s), w, h)),
    );
  }

  const item: FeedbackItem = { ...input, id, createdAt: new Date().toISOString(), status: 'open' };
  writeFileSync(join(dir, 'item.json'), JSON.stringify(item, null, 2) + '\n');
  return item;
}

export function listFeedback(): FeedbackItem[] {
  if (!existsSync(paths.feedback)) return [];
  return readdirSync(paths.feedback, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(paths.feedback, d.name, 'item.json')))
    .map((d) => JSON.parse(readFileSync(join(paths.feedback, d.name, 'item.json'), 'utf8')) as FeedbackItem)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
