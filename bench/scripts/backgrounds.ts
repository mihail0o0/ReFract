/**
 * Generates the scene background PNGs (deterministic) at device pixel size.
 * The same files are loaded by the web bench and by the iOS reference app,
 * so both sides see identical pixels. Run: pnpm bench:backgrounds
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import type { SceneFile } from '../src/scene';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { device } = JSON.parse(readFileSync(join(root, 'scenes/scenes.json'), 'utf8')) as SceneFile;
const W = device.width * device.scale;
const H = device.height * device.scale;
const S = device.scale;

// Each painter runs inside the browser; `s` = px per point.
const painters: Record<string, string> = {
  'stripes.png': `
    const cols = ['#ff3b30','#ff9500','#ffcc00','#34c759','#00c7be','#007aff','#5856d6','#af52de'];
    ctx.save(); ctx.translate(W/2, H/2); ctx.rotate(-Math.PI/4);
    const sw = 18*s, D = Math.hypot(W,H);
    for (let i = -Math.ceil(D/sw); i < D/sw; i++) { ctx.fillStyle = cols[((i % 8) + 8) % 8]; ctx.fillRect(i*sw, -D, sw, 2*D); }
    ctx.restore();`,
  'grid.png': `
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,W,H);
    ctx.strokeStyle = '#111';
    for (let p = 0; p <= Math.max(W,H); p += 12*s) {
      const major = Math.round(p/(12*s)) % 4 === 0;
      ctx.lineWidth = (major ? 2 : 1) * s * 0.5;
      ctx.beginPath(); ctx.moveTo(p,0); ctx.lineTo(p,H); ctx.moveTo(0,p); ctx.lineTo(W,p); ctx.stroke();
    }
    const cols = ['#ff3b30','#007aff','#34c759','#ff9500'];
    for (let y = 24; y < H/s; y += 48) for (let x = 24; x < W/s; x += 48) {
      ctx.fillStyle = cols[((x+y)/48|0) % 4]; ctx.beginPath(); ctx.arc(x*s, y*s, 5*s, 0, 7); ctx.fill();
    }`,
  'text.png': `
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,W,H);
    const words = 'liquid glass refracts light bending the content behind it with a soft rim and gentle blur while colour shifts at the very edge of every curved surface'.split(' ');
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let y = 30*s, i = 0;
    while (y < H) {
      const big = (i % 7) === 0;
      ctx.font = (big ? '700 ' + 26*s : '400 ' + 15*s) + 'px Helvetica, Arial, sans-serif';
      ctx.fillStyle = big ? '#000' : '#222';
      let line = '';
      while (ctx.measureText(line).width < W - 40*s) line += words[(rnd()*words.length)|0] + ' ';
      ctx.fillText(line, 16*s, y);
      y += (big ? 38 : 22) * s; i++;
    }`,
  'gradient.png': `
    const g = ctx.createLinearGradient(0,0,W,H);
    g.addColorStop(0,'#ff2d55'); g.addColorStop(0.35,'#ff9500'); g.addColorStop(0.65,'#5ac8fa'); g.addColorStop(1,'#5856d6');
    ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
    const spots = [[0.2,0.3,'#ffcc00'],[0.8,0.45,'#af52de'],[0.35,0.7,'#34c759'],[0.7,0.15,'#007aff']];
    for (const [x,y,c] of spots) { const r = ctx.createRadialGradient(x*W,y*H,0,x*W,y*H,0.45*W);
      r.addColorStop(0,c); r.addColorStop(1,'rgba(0,0,0,0)'); ctx.fillStyle = r; ctx.fillRect(0,0,W,H); }`,
  'edges.png': `
    const c = 40*s;
    for (let y = 0; y < H; y += c) for (let x = 0; x < W; x += c) {
      ctx.fillStyle = ((x/c + y/c) % 2) ? '#000' : '#fff'; ctx.fillRect(x, y, c, c); }
    ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = 3*s;
    ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(W,H); ctx.moveTo(W,0); ctx.lineTo(0,H); ctx.stroke();`,
  'blobs.png': blobs('#f2f2f7'),
  'blobs-dark.png': blobs('#0b0b0f'),
};

function blobs(bg: string): string {
  return `
    ctx.fillStyle = '${bg}'; ctx.fillRect(0,0,W,H);
    let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cols = ['#ff3b30','#ff9500','#ffcc00','#34c759','#00c7be','#007aff','#5856d6','#af52de','#ff2d55'];
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(rnd()*W, rnd()*H, (10 + rnd()*50)*s, 0, 7); ctx.fill();
    }`;
}

const out = join(root, 'backgrounds');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, body] of Object.entries(painters)) {
  const dataUrl = await page.evaluate(
    ({ W, H, s, body }) => {
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d')!;
      new Function('ctx', 'W', 'H', 's', body)(ctx, W, H, s);
      return canvas.toDataURL('image/png');
    },
    { W, H, s: S, body },
  );
  writeFileSync(join(out, file), Buffer.from(dataUrl.split(',')[1]!, 'base64'));
  console.log(`wrote backgrounds/${file} (${W}×${H})`);
}
await browser.close();
