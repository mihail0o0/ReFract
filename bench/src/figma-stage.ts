/**
 * Renders one Figma test case with our glass: the case's background export at
 * Figma size, our glass at the Figma frame's box, settings converted from
 * Figma's. Loaded headless by `pnpm figma` (?case=<folder>&o=<base64 JSON>).
 */
import { attach } from '@remenex/refract-core';
import { applySquircle } from './squircle';
import { figmaToOptions, FIGMA_MAP, type Box, type FigmaGlass, type FigmaMap } from './figma';

declare global {
  interface Window {
    __refractReady?: boolean;
  }
}

interface StageInput {
  caseId: string;
  width: number;
  height: number;
  box: Box;
  glass: FigmaGlass;
  map?: Partial<FigmaMap>;
  tier?: 'full' | 'fallback';
}

const q = new URLSearchParams(location.search);
const input = JSON.parse(atob(q.get('o')!.replace(/-/g, '+').replace(/_/g, '/'))) as StageInput;

const stage = document.getElementById('stage')!;
const bg = document.getElementById('bg') as HTMLImageElement;
const el = document.getElementById('glass')!;
stage.style.width = `${input.width}px`;
stage.style.height = `${input.height}px`;
Object.assign(el.style, {
  left: `${input.box.x}px`,
  top: `${input.box.y}px`,
  width: `${input.box.width}px`,
  height: `${input.box.height}px`,
  borderRadius: `${input.glass.cornerRadius}px`,
});
const options = figmaToOptions(input.glass, { ...FIGMA_MAP, ...input.map });
if ((options.cornerSmoothing ?? 0) > 0) applySquircle(el, input.glass.cornerRadius, options.cornerSmoothing!);

await new Promise<void>((r) => {
  bg.onload = () => r();
  bg.src = `/figma/${encodeURIComponent(input.caseId)}/background.png`;
});
await bg.decode();
const instance = attach(el, { ...options, tier: input.tier ?? 'full' });
await instance.ready();
await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
window.__refractReady = true;
