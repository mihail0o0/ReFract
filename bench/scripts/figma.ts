/**
 * Automatic Figma test: renders every case in bench/figma/ with ReFract and
 * scores it against Figma's export (same score as the Apple tests).
 * Usage: pnpm --filter @remenex/refract-bench figma [case ...] [--fallback]
 * Writes Figma | ours | difference strips to bench/report/figma/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { closeBrowser, encodePng, getBrowser, ROOT } from '../server/bench';
import { listCaseIds, loadCase, renderCase, scoreCase } from '../server/figma';
import { crop, type Rgba } from '../server/metrics';
import { cropOf } from '../src/scene';
import { figmaToAttributes } from '../src/figma';

const args = process.argv.slice(2);
const tier = args.includes('--fallback') ? 'fallback' : 'full';
const wanted = args.filter((a) => !a.startsWith('--'));
const ids = wanted.length ? wanted : listCaseIds();
if (!ids.length) {
  console.log('No Figma cases yet. Add folders to bench/figma/<case>/ with background.png, glass.png, settings.json.');
  process.exit(0);
}

const OUT = join(ROOT, 'report', 'figma');
mkdirSync(OUT, { recursive: true });
const server = await createServer({ root: ROOT, configFile: join(ROOT, 'vite.config.ts'), server: { port: 0 }, logLevel: 'error' });
await server.listen();
const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, '');
const browser = await getBrowser();

/** Images side by side with a gap. */
function strip(images: Rgba[], gap = 12): Rgba {
  const w = images.reduce((a, i) => a + i.width, 0) + gap * (images.length - 1);
  const h = Math.max(...images.map((i) => i.height));
  const out: Rgba = { width: w, height: h, data: new Uint8Array(w * h * 4).fill(255) };
  let x0 = 0;
  for (const img of images) {
    for (let y = 0; y < img.height; y++) {
      out.data.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), (y * w + x0) * 4);
    }
    x0 += img.width + gap;
  }
  return out;
}

const rows: { id: string; score: number; edge: number; interior: number }[] = [];
for (const id of ids) {
  try {
    const c = loadCase(id);
    const ours = await renderCase(browser, origin, c, {}, tier);
    const { score, heatmap } = scoreCase(c, ours);
    const r = cropOf(c.scene, c.device);
    const s = c.scale;
    const [x, y, w, h] = [r.x * s, r.y * s, r.width * s, r.height * s].map(Math.round) as [number, number, number, number];
    writeFileSync(join(OUT, `${id}${tier === 'fallback' ? '-fallback' : ''}-ours.png`), encodePng(ours));
    writeFileSync(join(OUT, `${id}${tier === 'fallback' ? '-fallback' : ''}.png`), encodePng(strip([crop(c.figma, x, y, w, h), crop(ours, x, y, w, h), heatmap])));
    rows.push({ id, score: score.score, edge: score.regions.edge.ssim, interior: score.regions.interior.ssim });
    const b = c.box;
    console.log(
      `${id.padEnd(24)} ${score.score.toFixed(1).padStart(5)}   edge ${score.regions.edge.ssim.toFixed(2)} · interior ${score.regions.interior.ssim.toFixed(2)} SSIM · ΔE ${score.regions.all.deltaE.toFixed(2)}`,
    );
    console.log(`  glass ${b.width}×${b.height} at ${b.x},${b.y}${c.boxFound ? ' (found automatically)' : ''} · ${figmaToAttributes(c.settings.glass).join(' ')}`);
  } catch (e) {
    console.log(`${id.padEnd(24)} ERROR  ${(e as Error).message}`);
  }
}
if (rows.length) {
  const mean = rows.reduce((a, r) => a + r.score, 0) / rows.length;
  console.log(`\n${tier} · ${rows.length} case(s) · mean ${mean.toFixed(1)} · strips (Figma | ours | difference) in ${OUT}`);
}
await closeBrowser();
await server.close();
