/**
 * Preview/bench only — NOT part of the library. Draws iOS-style continuous
 * corners on a bench element so it matches Apple's `.continuous` shape.
 * Stand-in until the Remenex squircle helper is wired in.
 */
import { smoothCorner } from '@remenex/refract-core';

export function applySquircle(el: HTMLElement, radius: number, smoothing: number, width: number, height: number): void {
  const c = smoothCorner(radius, smoothing, width, height);
  if (c.exponent <= 2.001 || !CSS.supports('corner-shape', 'superellipse(2)')) return;
  el.style.borderRadius = `${c.radius}px`;
  el.style.setProperty('corner-shape', `superellipse(${Math.log2(c.exponent)})`);
}
