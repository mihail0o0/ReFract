/**
 * Automatic tuning: coordinate descent over the numeric glass params for one
 * profile, maximising the mean bench score across that profile's scenes.
 * Usage: pnpm --filter @remenex/refract-bench tune <profile> [rounds] [key,key,...]
 * The optional key list limits tuning to those params (e.g. keep measured optics fixed).
 * Writes the best params to profiles/<profile>.json.
 * TUNE_TIER=fallback tunes the CSS-only fallback tier instead and writes only
 * what differs from the full profile to profiles/fallback-<profile>.json.
 */
import { join } from 'node:path';
import type { Page } from 'playwright';
import { createServer } from 'vite';
import { DEFAULT_PARAMS, PARAM_SCHEMA, type GlassParams } from '@remenex/refract-core';
import {
  closeBrowser, decodePng, getBrowser, hasReference, loadFallbackProfile, loadProfile, loadScenes, profileKey, readPng,
  referencePath, ROOT, saveProfile,
} from '../server/bench';
import { compare, type Rgba } from '../server/metrics';
import type { Scene } from '../src/scene';

type Numeric = Omit<GlassParams, 'tint'>;
const [profile = 'regular-light', roundsArg = '3', keysArg] = process.argv.slice(2);
const only = keysArg ? new Set(keysArg.split(',')) : null;
const rounds = Number(roundsArg);
const fallbackTier = process.env.TUNE_TIER === 'fallback';
const { device, scenes: all } = loadScenes();
const onlyScenes = process.env.TUNE_SCENES ? new Set(process.env.TUNE_SCENES.split(',')) : null;
const scenes = all.filter(
  (s) => profileKey(s) === profile && hasReference(s.id) && !s.glass.tint && (!onlyScenes || onlyScenes.has(s.id)),
);
if (!scenes.length) throw new Error(`No scenes with references for profile ${profile}`);

const server = await createServer({ root: ROOT, configFile: join(ROOT, 'vite.config.ts'), server: { port: 0 }, logLevel: 'error' });
await server.listen();
const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, '');
const browser = await getBrowser();

const pages: { scene: Scene; page: Page; ref: Rgba }[] = [];
for (const scene of scenes) {
  const page = await browser.newPage({ viewport: { width: device.width, height: device.height }, deviceScaleFactor: device.scale });
  await page.goto(`${origin}/stage.html?scene=${scene.id}${fallbackTier ? '&tier=fallback' : ''}`);
  await page.waitForFunction(() => window.__refractReady === true);
  pages.push({ scene, page, ref: readPng(referencePath(scene.id)) });
}

async function evaluate(p: Numeric): Promise<number> {
  const scores = await Promise.all(
    pages.map(async ({ scene, page, ref }) => {
      await page.evaluate((params) => window.__refractSet!(params), p);
      const ours = decodePng(await page.screenshot({ type: 'png' }));
      return compare(ref, ours, scene, device).score.score;
    }),
  );
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

const { tint: _t, ...defaults } = DEFAULT_PARAMS;
const fullProfile: Numeric = { ...defaults, ...(loadProfile(profile) as Partial<Numeric>) };
let best: Numeric = fallbackTier ? { ...defaults, ...(loadFallbackProfile(profile) as Partial<Numeric>) } : fullProfile;
/** What to store: the whole profile, or (fallback) only the keys that differ from the full one. */
const toSave = (p: Numeric): Partial<Numeric> =>
  fallbackTier
    ? Object.fromEntries(Object.entries(p).filter(([k, v]) => fullProfile[k as keyof Numeric] !== v))
    : p;
let bestScore = await evaluate(best);
console.log(`start ${bestScore.toFixed(2)} on ${scenes.map((s) => s.id).join(', ')}`);

const specs = PARAM_SCHEMA.filter((s) => s.key !== 'tint' && (!only || only.has(s.key)));
for (let round = 0; round < rounds; round++) {
  const frac = 0.2 / (round + 1); // step as a fraction of the slider range
  for (const spec of specs) {
    const key = spec.key as keyof Numeric;
    const step = Math.max(spec.step, (spec.max - spec.min) * frac);
    for (const dir of [1, -1]) {
      let improved = true;
      while (improved) {
        improved = false;
        const v = Math.min(spec.max, Math.max(spec.min, best[key] + dir * step));
        if (v === best[key]) break;
        const cand = { ...best, [key]: Math.round(v / spec.step) * spec.step };
        const s = await evaluate(cand);
        if (s > bestScore + 0.02) {
          best = cand;
          bestScore = s;
          improved = true;
          console.log(`  ${key} = ${cand[key].toFixed(3)} → ${s.toFixed(2)}`);
        }
      }
    }
  }
  console.log(`round ${round + 1}: ${bestScore.toFixed(2)}`);
  if (!process.env.TUNE_DRY) saveProfile(fallbackTier ? `fallback-${profile}` : profile, toSave(best));
}

await closeBrowser();
await server.close();
console.log(JSON.stringify(best));
