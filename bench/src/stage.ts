/**
 * Renders one scene with our glass at its exact geometry. Loaded on its own by
 * the headless scorer, and inside an iframe by the bench UI (live params via postMessage).
 */
import { attach, type AttachOptions, type GlassParams } from '@remenex/refract-core';
import { applySquircle } from './squircle';
import { radiusOf, type SceneFile } from './scene';
import sceneFile from '../scenes/scenes.json';

declare global {
  interface Window {
    __refractReady?: boolean;
    /** Apply params and resolve once the new filter is painted (used by the tuner). */
    __refractSet?: (params: Partial<GlassParams>) => Promise<void>;
  }
}

export type StageMessage =
  | { type: 'params'; params: Partial<GlassParams>; tier?: 'full' | 'lite' }
  | { type: 'scene'; sceneId: string };

const { device, scenes } = sceneFile as SceneFile;
const q = new URLSearchParams(location.search);
const scene = scenes.find((s) => s.id === q.get('scene')) ?? scenes[0]!;
const initial = q.get('p');
let params: Partial<GlassParams> = initial
  ? (JSON.parse(atob(initial.replace(/-/g, '+').replace(/_/g, '/'))) as Partial<GlassParams>)
  : {};
let tier: 'full' | 'lite' = q.get('tier') === 'lite' ? 'lite' : 'full';

const stage = document.getElementById('stage')!;
const bg = document.getElementById('bg') as HTMLImageElement;
const glass = document.getElementById('glass')!;
stage.style.width = `${device.width}px`;
stage.style.height = `${device.height}px`;

const g = scene.glass;
Object.assign(glass.style, {
  left: `${g.x}px`,
  top: `${g.y}px`,
  width: `${g.width}px`,
  height: `${g.height}px`,
  borderRadius: `${radiusOf(g)}px`,
});
// Apple's reference shapes use continuous corners (capsules are unaffected).
const SMOOTHING = 0.6;
applySquircle(glass, radiusOf(g), SMOOTHING, g.width, g.height);

function options(): AttachOptions {
  // Bench profiles are raw internal params (the tuner works on those).
  return { params, cornerSmoothing: SMOOTHING, cornerRadius: radiusOf(g), ...(g.tint ? { tint: g.tint } : {}), theme: scene.appearance, tier };
}

const loaded = new Promise<void>((r) => {
  bg.onload = () => r();
  bg.src = `/backgrounds/${scene.background}`;
});
const instance = attach(glass, options());

window.addEventListener('message', (e: MessageEvent<StageMessage>) => {
  if (e.data?.type === 'params') {
    params = e.data.params;
    if (e.data.tier) tier = e.data.tier;
    instance.update(options());
  }
});

await loaded;
await bg.decode();
await instance.ready();
await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
window.__refractSet = async (next) => {
  params = next;
  instance.update(options());
  await instance.ready();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
};
window.__refractReady = true;
