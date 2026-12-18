/** Calibrates FIGMA_MAP: sweeps each factor on one Figma case and prints the best. Usage: pnpm figma:tune [case] */
import { join } from 'node:path';
import { createServer } from 'vite';
import { closeBrowser, getBrowser, ROOT } from '../server/bench';
import { loadCase, renderCase, scoreCase } from '../server/figma';
import { FIGMA_MAP, type FigmaMap } from '../src/figma';
const server = await createServer({ root: ROOT, configFile: join(ROOT, 'vite.config.ts'), server: { port: 0 }, logLevel: 'error' });
await server.listen();
const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, '');
const browser = await getBrowser();
const c = loadCase(process.argv[2] ?? 'office-transparent');
const sc = async (m: Partial<FigmaMap>) => scoreCase(c, await renderCase(browser, origin, c, m, 'full')).score;
let map: Partial<FigmaMap> = {};
let best = await sc(map);
console.log('start', best.score.toFixed(2));
const grid: Record<string, number[]> = {
  dispersionPerDispersion: [0, 0.05, 0.1, 0.2, 0.4],
  rimPerIntensity: [0.2, 0.4, 0.6, 0.8, 1],
  bendPerRefraction: [0.3, 0.5, 0.7, 0.9, 1.1],
  edgePerDepth: [0.3, 0.5, 0.7, 1, 1.2],
  fillShade: [0.8, 0.83, 0.85, 0.87, 0.9],
};
for (let pass = 0; pass < 2; pass++) for (const [k, vals] of Object.entries(grid)) {
  for (const v of vals) {
    const m = { ...map, [k]: v };
    const s = await sc(m);
    if (s.score > best.score + 0.05) { best = s; map = m; }
  }
  console.log(pass, k, (map as any)[k] ?? (FIGMA_MAP as any)[k], best.score.toFixed(2), 'edge', best.regions.edge.ssim.toFixed(3), 'int', best.regions.interior.ssim.toFixed(3), 'dE', best.regions.all.deltaE.toFixed(2));
}
console.log(JSON.stringify(map));
await closeBrowser(); await server.close();
