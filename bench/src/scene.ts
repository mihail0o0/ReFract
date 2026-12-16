export interface Device {
  name: string;
  /** Logical size in points (= CSS px). */
  width: number;
  height: number;
  /** Pixels per point of the reference screenshots. */
  scale: number;
}

export interface GlassSpec {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Corner radius in points, or "capsule" (= half the shorter side). */
  radius: number | 'capsule';
  variant: 'regular' | 'clear';
  tint?: string;
}

export interface Scene {
  id: string;
  title: string;
  background: string;
  appearance: 'light' | 'dark';
  glass: GlassSpec;
}

export interface SceneFile {
  device: Device;
  scenes: Scene[];
}

export function radiusOf(g: GlassSpec): number {
  return g.radius === 'capsule' ? Math.min(g.width, g.height) / 2 : g.radius;
}

/** Region of interest for scoring: glass bounds + margin (shadow), in points. */
export function cropOf(scene: Scene, device: Device, margin = 32): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const g = scene.glass;
  const x = Math.max(0, g.x - margin);
  const y = Math.max(0, g.y - margin);
  return {
    x,
    y,
    width: Math.min(device.width, g.x + g.width + margin) - x,
    height: Math.min(device.height, g.y + g.height + margin) - y,
  };
}
