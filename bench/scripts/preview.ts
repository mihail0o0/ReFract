/**
 * Builds a static, shareable preview: Apple vs ours for every scene (crops
 * around the glass) + a live draggable demo of our current glass.
 * Usage: pnpm --filter @remenex/refract-bench preview  → bench/preview/
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { createServer } from 'vite';
import {
  closeBrowser, encodePng, getBrowser, hasReference, loadFallbackProfile, loadProfile, loadScenes, profileKey, readPng,
  referencePath, renderOurs, ROOT,
} from '../server/bench';
import { compare, crop } from '../server/metrics';
import { radiusOf, type Scene } from '../src/scene';

const OUT = join(ROOT, 'preview');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'img'), { recursive: true });

const server = await createServer({ root: ROOT, configFile: join(ROOT, 'vite.config.ts'), server: { port: 0 }, logLevel: 'error' });
await server.listen();
const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, '');
const { device, scenes } = loadScenes();
const s = device.scale;
const browser = await getBrowser();
const conv = await browser.newPage();

/** PNG buffer → WebP file via Chromium's encoder (keeps the artifact small). */
async function webp(png: Buffer, file: string, quality = 0.9): Promise<void> {
  const data = await conv.evaluate(
    async ({ b64, q }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      return c.toDataURL('image/webp', q);
    },
    { b64: png.toString('base64'), q: quality },
  );
  writeFileSync(join(OUT, file), Buffer.from(data.split(',')[1]!, 'base64'));
}

interface Row {
  id: string;
  title: string;
  meta: string;
  score: number;
  edge: number;
  interior: number;
  fallback: { score: number; edge: number; interior: number };
}
const rows: Row[] = [];
const MARGIN = 24;

for (const scene of scenes) {
  if (!hasReference(scene.id)) continue;
  const params = loadProfile(profileKey(scene));
  const ref = readPng(referencePath(scene.id));
  const ours = await renderOurs(origin, scene, params);
  const { score } = compare(ref, ours, scene, device);
  const g = scene.glass;
  const [x, y, w, h] = [g.x - MARGIN, g.y - MARGIN, g.width + 2 * MARGIN, g.height + 2 * MARGIN].map((v) => Math.round(v * s)) as [number, number, number, number];
  await webp(encodePng(crop(ref, x, y, w, h)), `img/${scene.id}-apple.webp`);
  await webp(encodePng(crop(ours, x, y, w, h)), `img/${scene.id}-ours.webp`);
  // Same scene in the fallback (what Safari / iPhone / Firefox get).
  const fallback = await renderOurs(origin, scene, loadFallbackProfile(profileKey(scene)), 'fallback');
  const fallbackScore = compare(ref, fallback, scene, device).score;
  await webp(encodePng(crop(fallback, x, y, w, h)), `img/${scene.id}-fallback.webp`);
  rows.push({
    id: scene.id,
    title: scene.title,
    meta: `${g.variant} · ${scene.appearance}${g.tint ? ` · tint ${g.tint}` : ''} · ${g.width}×${g.height}`,
    score: score.score,
    edge: score.regions.edge.ssim,
    interior: score.regions.interior.ssim,
    fallback: { score: fallbackScore.score, edge: fallbackScore.regions.edge.ssim, interior: fallbackScore.regions.interior.ssim },
  });
  console.log(`${scene.id}: ${score.score.toFixed(1)} (fallback ${fallbackScore.score.toFixed(1)})`);
}

// Presets: the Control Center demo, built only from `control` and `button` presets.
{
  const page = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2 });
  await page.goto(`${origin}/demos/control-center.html`);
  await page.waitForFunction(() => (window as unknown as { __refractReady?: boolean }).__refractReady === true, null, { timeout: 15000 });
  await webp(await page.screenshot({ clip: { x: 0, y: 220, width: 402, height: 500 } }), 'img/control-center.webp', 0.9);
  await page.close();
}

// Live demo: backgrounds + bundled core.
for (const bg of ['stripes.png', 'blobs.png', 'text.png', 'grid.png']) {
  await webp(readFileSync(join(ROOT, 'backgrounds', bg)), `img/bg-${bg.replace('.png', '')}.webp`, 0.92);
}
const bundle = await build({
  entryPoints: [join(ROOT, '../packages/core/src/index.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'RefractCore',
  minify: true,
  write: false,
});
writeFileSync(join(OUT, 'core.js'), bundle.outputFiles[0]!.text);
// Preview-only helper: Remenex-style squircle corners (monoco). Kept out of core.js.
const sq = await build({
  entryPoints: [join(ROOT, 'src/preview-squircle.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'PreviewSquircle',
  minify: true,
  write: false,
});
writeFileSync(join(OUT, 'squircle.js'), sq.outputFiles[0]!.text);
// Figma comparison page: the Figma → ReFract mapping, bundled for the browser.
const fm = await build({
  entryPoints: [join(ROOT, 'src/figma.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'FigmaMap',
  minify: true,
  write: false,
});
writeFileSync(join(OUT, 'figma.js'), fm.outputFiles[0]!.text);
writeFileSync(join(OUT, 'figma.html'), readFileSync(join(ROOT, 'scripts/figma.html'), 'utf8'));

const profiles = Object.fromEntries(
  ['regular-light', 'regular-dark', 'clear-light'].map((k) => [k, loadProfile(k)]),
);
const mean = rows.reduce((a, r) => a + r.score, 0) / rows.length;
const template = readFileSync(join(ROOT, 'scripts/preview.html'), 'utf8');
const sceneById = new Map<string, Scene>(scenes.map((sc) => [sc.id, sc]));
const html = template
  .replace('/*DATA*/', `const DATA=${JSON.stringify({
    rows: rows.map((r) => ({ ...r, radius: radiusOf(sceneById.get(r.id)!.glass) })),
    mean,
    fallbackMean: rows.reduce((a, r) => a + r.fallback.score, 0) / rows.length,
    profiles,
    built: new Date().toISOString().slice(0, 16).replace('T', ' '),
  })};`);
writeFileSync(join(OUT, 'index.html'), html);

await closeBrowser();
await server.close();
console.log(`\nmean ${mean.toFixed(1)} → ${OUT}`);
