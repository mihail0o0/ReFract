/**
 * Scores every scene that has an Apple reference. Writes bench/report/.
 * Usage: pnpm bench:score [--accept] [scene-id ...]
 *   --accept  store current scores as the baseline (bench/baseline.json)
 * Exits non-zero if any scene drops more than 0.5 points below baseline.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { closeBrowser, hasReference, loadScenes, paths, ROOT, scoreScene } from '../server/bench';
import type { SceneScore } from '../server/metrics';

const args = process.argv.slice(2);
const accept = args.includes('--accept');
const only = args.filter((a) => !a.startsWith('--'));
const baselineFile = join(ROOT, 'baseline.json');
const baseline: Record<string, number> = existsSync(baselineFile)
  ? (JSON.parse(readFileSync(baselineFile, 'utf8')) as Record<string, number>)
  : {};

const server = await createServer({
  root: ROOT,
  configFile: join(ROOT, 'vite.config.ts'),
  server: { port: 0 },
  logLevel: 'error',
});
await server.listen();
const origin = server.resolvedUrls?.local[0]?.replace(/\/$/, '') ?? 'http://localhost:5173';

mkdirSync(paths.report, { recursive: true });
const results: SceneScore[] = [];
let regressions = 0;
try {
  for (const scene of loadScenes().scenes) {
    if (only.length && !only.includes(scene.id)) continue;
    if (!hasReference(scene.id)) {
      console.log(`    -  ${scene.id.padEnd(22)} no reference`);
      continue;
    }
    const r = await scoreScene(origin, scene.id);
    results.push(r.score);
    writeFileSync(join(paths.report, `${scene.id}.heatmap.png`), r.heatmapPng);
    writeFileSync(join(paths.report, `${scene.id}.ours.png`), r.oursPng);
    const base = baseline[scene.id];
    const diff = base === undefined ? 0 : r.score.score - base;
    const delta = base === undefined ? '' : ` (${diff >= 0 ? '+' : ''}${diff.toFixed(1)})`;
    if (base !== undefined && diff < -0.5) regressions++;
    const g = r.score.regions;
    console.log(
      `${r.score.score.toFixed(1).padStart(5)}  ${scene.id.padEnd(22)} ` +
        `edge ssim ${g.edge.ssim.toFixed(3)} ΔE ${g.edge.deltaE.toFixed(2)} | ` +
        `interior ssim ${g.interior.ssim.toFixed(3)} ΔE ${g.interior.deltaE.toFixed(2)}${delta}`,
    );
  }
} finally {
  await closeBrowser();
  await server.close();
}

writeFileSync(join(paths.report, 'latest.json'), JSON.stringify(results, null, 2) + '\n');
if (results.length) {
  const mean = results.reduce((a, r) => a + r.score, 0) / results.length;
  console.log(`\nmean ${mean.toFixed(1)} over ${results.length} scene(s)`);
}
if (accept) {
  for (const r of results) baseline[r.sceneId] = Math.round(r.score * 10) / 10;
  writeFileSync(baselineFile, JSON.stringify(baseline, null, 2) + '\n');
  console.log('baseline updated');
} else if (regressions) {
  console.error(`${regressions} scene(s) regressed vs baseline`);
  process.exit(1);
}
