import { DEFAULT_PARAMS, PARAM_SCHEMA, type GlassParams } from '@remenex/refract-core';
import type { Device, Scene } from './scene';
import type { StageMessage } from './stage';

type View = 'ours' | 'reference' | 'side' | 'onion' | 'swipe' | 'difference' | 'heatmap';
type BenchScene = Scene & { hasReference: boolean; profile: string };
type NumericParams = Omit<GlassParams, 'tint'>;

interface RegionScore { ssim: number; deltaE: number; mismatch: number }
interface ScoreResponse {
  score: { score: number; regions: Record<'all' | 'edge' | 'interior' | 'shadow', RegionScore>; crop: { x: number; y: number; width: number; height: number } };
  heatmap: string;
}
interface FeedbackItem { id: string; sceneId: string; category: string; note: string; status: string; resolution?: string }

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};

const ui = {
  scene: $<HTMLSelectElement>('scene'),
  sceneInfo: $('scene-info'),
  views: $('views'),
  mix: $<HTMLInputElement>('mix'),
  mixRow: $('mix-row'),
  zoom: $<HTMLSelectElement>('zoom'),
  tier: $<HTMLSelectElement>('tier'),
  viewer: $('viewer'),
  paneOurs: $('pane-ours'),
  paneRef: $('pane-ref'),
  ours: $<HTMLIFrameElement>('ours'),
  reference: $<HTMLImageElement>('reference'),
  heatmap: $<HTMLImageElement>('heatmap'),
  params: $('params'),
  profileKey: $('profile-key'),
  scoreBtn: $<HTMLButtonElement>('score-btn'),
  scoreOut: $('score-out'),
  markBtn: $<HTMLButtonElement>('mark-btn'),
  markLayer: $('mark-layer'),
  markBox: $('mark-box'),
  markForm: $<HTMLFormElement>('mark-form'),
  markCat: $<HTMLSelectElement>('mark-cat'),
  markNote: $<HTMLTextAreaElement>('mark-note'),
  markCancel: $<HTMLButtonElement>('mark-cancel'),
  feedbackList: $('feedback-list'),
};

const GAP = 16;
const state = {
  device: null as Device | null,
  scenes: [] as BenchScene[],
  scene: null as BenchScene | null,
  view: (localStorage.getItem('bench.view') as View | null) ?? 'side',
  params: { ...DEFAULT_PARAMS } as NumericParams,
  saved: { ...DEFAULT_PARAMS } as NumericParams,
  marking: false,
  markOnRef: false,
  markRect: null as { x: number; y: number; width: number; height: number } | null,
  heatmapCrop: null as ScoreResponse['score']['crop'] | null,
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...init });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

function numericDefaults(): NumericParams {
  const { tint: _tint, ...rest } = DEFAULT_PARAMS;
  return rest;
}

// ---- params panel ------------------------------------------------------------

const inputs = new Map<keyof NumericParams, { input: HTMLInputElement; out: HTMLOutputElement; row: HTMLElement }>();

function buildParamsPanel(): void {
  let group = '';
  for (const spec of PARAM_SCHEMA) {
    if (spec.key === 'tint') continue;
    const key = spec.key as keyof NumericParams;
    if (spec.group !== group) {
      group = spec.group;
      const t = document.createElement('div');
      t.className = 'group-title';
      t.textContent = group;
      ui.params.appendChild(t);
    }
    const row = document.createElement('div');
    row.className = 'param';
    const label = document.createElement('label');
    label.textContent = spec.label;
    label.title = key;
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: String(spec.min), max: String(spec.max), step: String(spec.step) });
    const out = document.createElement('output');
    input.addEventListener('input', () => {
      state.params[key] = Number(input.value);
      syncParamsUi();
      pushParams();
    });
    label.addEventListener('dblclick', () => {
      state.params[key] = state.saved[key];
      syncParamsUi();
      pushParams();
    });
    row.append(label, input, out);
    ui.params.appendChild(row);
    inputs.set(key, { input, out, row });
  }
}

function syncParamsUi(): void {
  for (const [key, { input, out, row }] of inputs) {
    input.value = String(state.params[key]);
    out.textContent = String(state.params[key]);
    row.classList.toggle('changed', state.params[key] !== state.saved[key]);
  }
}

function pushParams(): void {
  const msg: StageMessage = { type: 'params', params: state.params, tier: ui.tier.value as 'full' | 'fallback' };
  ui.ours.contentWindow?.postMessage(msg, location.origin);
}

// ---- scene + view ------------------------------------------------------------

async function selectScene(id: string): Promise<void> {
  const scene = state.scenes.find((s) => s.id === id) ?? state.scenes[0]!;
  state.scene = scene;
  localStorage.setItem('bench.scene', scene.id);
  ui.scene.value = scene.id;
  ui.sceneInfo.textContent = `${scene.glass.variant} · ${scene.appearance}${scene.glass.tint ? ` · tint ${scene.glass.tint}` : ''} · ${scene.glass.width}×${scene.glass.height}`;
  ui.profileKey.textContent = `profile: ${scene.profile}`;

  const saved = await api<Partial<NumericParams>>(`/api/profiles/${scene.profile}`);
  state.saved = { ...numericDefaults(), ...saved };
  state.params = { ...state.saved };
  syncParamsUi();

  const p = btoa(JSON.stringify(state.params)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  ui.ours.src = `/stage.html?scene=${encodeURIComponent(scene.id)}&tier=${ui.tier.value}&p=${p}`;
  ui.paneRef.classList.toggle('missing', !scene.hasReference);
  ui.reference.src = scene.hasReference ? `/references/${scene.id}.png?t=${Date.now()}` : '';
  ui.heatmap.removeAttribute('src');
  state.heatmapCrop = null;
  ui.scoreBtn.disabled = !scene.hasReference;
  ui.scoreOut.textContent = scene.hasReference
    ? 'Press to render headless and compare.'
    : 'Needs an Apple reference capture for this scene.';
  layout();
}

function layout(): void {
  const d = state.device;
  if (!d) return;
  const v = state.view;
  localStorage.setItem('bench.view', v);
  for (const b of ui.views.querySelectorAll('button')) b.classList.toggle('on', b.dataset.view === v);
  ui.mixRow.style.display = v === 'onion' || v === 'swipe' ? '' : 'none';

  const W = d.width;
  const H = d.height;
  const side = v === 'side';
  ui.viewer.style.width = `${side ? 2 * W + GAP : W}px`;
  ui.viewer.style.height = `${H}px`;
  ui.viewer.style.setProperty('zoom', ui.zoom.value);
  ui.ours.width = String(W);
  ui.ours.height = String(H);
  ui.reference.style.width = `${W}px`;
  ui.reference.style.height = `${H}px`;
  for (const pane of [ui.paneOurs, ui.paneRef]) {
    pane.style.width = `${W}px`;
    pane.style.height = `${H}px`;
  }

  const mix = Number(ui.mix.value) / 100;
  ui.paneOurs.style.display = v === 'reference' || v === 'heatmap' ? 'none' : '';
  ui.paneRef.style.display = v === 'ours' ? 'none' : '';
  ui.paneRef.style.left = side ? `${W + GAP}px` : '0';
  ui.paneRef.style.opacity = v === 'onion' ? String(mix) : '1';
  ui.paneRef.style.clipPath = v === 'swipe' ? `inset(0 0 0 ${mix * 100}%)` : 'none';
  ui.paneRef.style.mixBlendMode = v === 'difference' ? 'difference' : 'normal';
  ui.paneRef.style.pointerEvents = 'none';

  const showHeat = v === 'heatmap' && state.heatmapCrop && ui.heatmap.getAttribute('src');
  ui.heatmap.style.display = showHeat ? 'block' : 'none';
  if (v === 'heatmap') ui.paneRef.style.opacity = '0.15';
  if (state.heatmapCrop) {
    const c = state.heatmapCrop;
    Object.assign(ui.heatmap.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${c.width}px`, height: `${c.height}px` });
  }
}

// ---- scoring -----------------------------------------------------------------

const fmt = (n: number, d = 3): string => n.toFixed(d);

async function score(): Promise<void> {
  const scene = state.scene;
  if (!scene) return;
  ui.scoreBtn.disabled = true;
  ui.scoreOut.textContent = 'Rendering headless and comparing…';
  try {
    const r = await api<ScoreResponse>('/api/score', {
      method: 'POST',
      body: JSON.stringify({ sceneId: scene.id, params: state.params }),
    });
    state.heatmapCrop = r.score.crop;
    ui.heatmap.src = r.heatmap;
    const rows = (['all', 'edge', 'interior', 'shadow'] as const)
      .map((k) => {
        const s = r.score.regions[k];
        return `<tr><td>${k}</td><td>${fmt(s.ssim)}</td><td>${fmt(s.deltaE, 2)}</td><td>${fmt(s.mismatch * 100, 1)}%</td></tr>`;
      })
      .join('');
    ui.scoreOut.innerHTML = `<div class="big">${r.score.score.toFixed(1)}<span class="muted"> / 100</span></div>
      <table><tr><th>region</th><th>SSIM</th><th>ΔE</th><th>ΔE&gt;5</th></tr>${rows}</table>
      <p class="muted">SSIM: higher is better (1 = same). ΔE: lower is better (&lt;2 ≈ invisible).</p>`;
    layout();
  } catch (err) {
    ui.scoreOut.textContent = `Error: ${(err as Error).message}`;
  } finally {
    ui.scoreBtn.disabled = false;
  }
}

// ---- marking -----------------------------------------------------------------

function toScenePoint(e: PointerEvent): { x: number; y: number } {
  const zoom = Number(ui.zoom.value);
  const rect = ui.viewer.getBoundingClientRect();
  const W = state.device?.width ?? 0;
  // Chromium reports zoomed rects; pointer coords are unzoomed client px.
  let x = (e.clientX - rect.left) / zoom;
  const y = (e.clientY - rect.top) / zoom;
  if (state.view === 'side' && x > W) x -= W + GAP;
  return { x: Math.max(0, Math.min(W, x)), y };
}

function setupMarking(): void {
  let start: { x: number; y: number } | null = null;
  const draw = (r: { x: number; y: number; width: number; height: number }): void => {
    const offset = state.view === 'side' && state.markOnRef ? (state.device?.width ?? 0) + GAP : 0;
    Object.assign(ui.markBox.style, {
      display: 'block',
      left: `${r.x + offset}px`,
      top: `${r.y}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
  };
  ui.markLayer.addEventListener('pointerdown', (e) => {
    const zoom = Number(ui.zoom.value);
    const rect = ui.viewer.getBoundingClientRect();
    state.markOnRef = state.view === 'side' && (e.clientX - rect.left) / zoom > (state.device?.width ?? 0);
    start = toScenePoint(e);
    ui.markLayer.setPointerCapture(e.pointerId);
  });
  ui.markLayer.addEventListener('pointermove', (e) => {
    if (!start) return;
    const p = toScenePoint(e);
    state.markRect = {
      x: Math.min(start.x, p.x),
      y: Math.min(start.y, p.y),
      width: Math.abs(p.x - start.x),
      height: Math.abs(p.y - start.y),
    };
    draw(state.markRect);
  });
  ui.markLayer.addEventListener('pointerup', () => {
    start = null;
    if (state.markRect && state.markRect.width > 3 && state.markRect.height > 3) {
      ui.markForm.hidden = false;
      ui.markNote.focus();
    }
  });
  ui.markCancel.addEventListener('click', () => {
    ui.markForm.hidden = true;
    ui.markBox.style.display = 'none';
    state.markRect = null;
  });
  ui.markForm.addEventListener('submit', (e) => {
    e.preventDefault();
    void (async () => {
      if (!state.scene || !state.markRect) return;
      const btn = ui.markForm.querySelector('button[type=submit]') as HTMLButtonElement;
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await api('/api/feedback', {
          method: 'POST',
          body: JSON.stringify({
            sceneId: state.scene.id,
            rect: state.markRect,
            category: ui.markCat.value,
            note: ui.markNote.value,
            params: state.params,
          }),
        });
        ui.markNote.value = '';
        ui.markForm.hidden = true;
        ui.markBox.style.display = 'none';
        state.markRect = null;
        await loadFeedback();
      } catch (err) {
        alert(`Could not save: ${(err as Error).message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save note';
      }
    })();
  });
  ui.markBtn.addEventListener('click', () => {
    state.marking = !state.marking;
    ui.markBtn.textContent = `Mark mode: ${state.marking ? 'on' : 'off'}`;
    ui.markBtn.classList.toggle('on', state.marking);
    ui.markLayer.classList.toggle('active', state.marking);
  });
}

async function loadFeedback(): Promise<void> {
  const items = await api<FeedbackItem[]>('/api/feedback');
  ui.feedbackList.innerHTML = '';
  for (const it of items) {
    const li = document.createElement('li');
    const status = document.createElement('span');
    status.className = `status ${it.status}`;
    status.textContent = it.status;
    const title = document.createElement('strong');
    title.textContent = `${it.sceneId} · ${it.category}`;
    const note = document.createElement('div');
    note.textContent = it.note;
    li.append(status, title, note);
    if (it.resolution) {
      const res = document.createElement('div');
      res.className = 'muted';
      res.textContent = `→ ${it.resolution}`;
      li.append(res);
    }
    li.addEventListener('click', () => void selectScene(it.sceneId));
    ui.feedbackList.appendChild(li);
  }
  if (!items.length) ui.feedbackList.innerHTML = '<li class="muted">No notes yet.</li>';
}

// ---- boot --------------------------------------------------------------------

async function boot(): Promise<void> {
  const data = await api<{ device: Device; scenes: BenchScene[] }>('/api/scenes');
  state.device = data.device;
  state.scenes = data.scenes;
  for (const s of data.scenes) {
    const o = document.createElement('option');
    o.value = s.id;
    o.textContent = `${s.hasReference ? '●' : '○'} ${s.title}`;
    ui.scene.appendChild(o);
  }
  buildParamsPanel();
  setupMarking();

  ui.scene.addEventListener('change', () => void selectScene(ui.scene.value));
  ui.views.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).dataset.view as View | undefined;
    if (v) {
      state.view = v;
      layout();
    }
  });
  ui.mix.addEventListener('input', layout);
  ui.zoom.addEventListener('change', layout);
  ui.tier.addEventListener('change', pushParams);
  ui.ours.addEventListener('load', pushParams);
  ui.scoreBtn.addEventListener('click', () => void score());
  $('save-profile').addEventListener('click', () => {
    if (!state.scene) return;
    void api(`/api/profiles/${state.scene.profile}`, { method: 'PUT', body: JSON.stringify(state.params) }).then(() => {
      state.saved = { ...state.params };
      syncParamsUi();
    });
  });
  $('reset-profile').addEventListener('click', () => {
    state.params = { ...state.saved };
    syncParamsUi();
    pushParams();
  });
  $('copy-json').addEventListener('click', () => void navigator.clipboard.writeText(JSON.stringify(state.params, null, 2)));

  await selectScene(localStorage.getItem('bench.scene') ?? data.scenes[0]!.id);
  await loadFeedback();
}

void boot();
