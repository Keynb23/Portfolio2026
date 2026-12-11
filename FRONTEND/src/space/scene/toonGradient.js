import * as THREE from "three";

// A tiny stepped gradient for MeshToonMaterial: NearestFilter makes the
// lighting snap into flat bands instead of a smooth falloff.
const cache = new Map();
export function toonGradient(steps = 3) {
  if (cache.has(steps)) return cache.get(steps);
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const v = Math.round(((i + 0.6) / steps) * 255);
    data.set([v, v, v, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cache.set(steps, tex);
  return tex;
}
