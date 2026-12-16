/**
 * Preview/bench only — NOT part of the library.
 * Continuous (squircle) corners the way Remenex sites draw them: remenex-squircle
 * is a thin wrapper over monoco (`addCorners(el, { borderRadius, smoothing, clip })`),
 * so we call monoco directly with the same options.
 *
 * monoco clips the element with `clip-path: path(...)`, which also clips the
 * element's own box-shadow. `shadowLayer` puts the drop shadow on a sibling
 * behind the glass instead.
 */
import { addCorners, draw } from '@monokai/monoco';

export function applySquircle(el: HTMLElement, radius: number, smoothing: number): void {
  el.style.borderRadius = '0';
  const opts = { borderRadius: radius, smoothing, clip: true };
  // Same pattern as remenex-squircle: observe once, redraw on later changes.
  if (el.dataset.squircle) draw(el, opts);
  else addCorners(el, { ...opts, observe: true });
  el.dataset.squircle = 'true';
}

/** A shadow-only twin placed right behind `el` (same box, plain rounded corners). */
export function shadowLayer(el: HTMLElement, radius: number, shadow: string): HTMLElement {
  const s = el.ownerDocument.createElement('div');
  s.setAttribute('aria-hidden', 'true');
  Object.assign(s.style, {
    position: 'absolute',
    left: el.style.left,
    top: el.style.top,
    width: el.style.width,
    height: el.style.height,
    borderRadius: `${radius}px`,
    boxShadow: shadow,
    pointerEvents: 'none',
  });
  el.before(s);
  return s;
}

/** Keep a shadow twin in step with its glass after it moved or resized. */
export function syncShadowLayer(el: HTMLElement, s: HTMLElement, radius: number): void {
  Object.assign(s.style, {
    left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`,
    width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, borderRadius: `${radius}px`,
  });
}
