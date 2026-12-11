import * as THREE from "three";
import { INTRO_STAR } from "../journey";

export const PALETTE = {
  ink: "#0a0a0a",
  forest: "#2f5d3a",
  sage: "#9cbfa3",
  sand: "#f1eee7",
  purple: "#5b3f8a",
  gold: "#e8c07d",
};

// INTRO_STAR doubles as the scene's sun: every lit object takes its light
// direction from the star's position.
export const STAR_POS = new THREE.Vector3(...INTRO_STAR.position);
export function sunDirFrom(pos, target = new THREE.Vector3()) {
  return target.copy(STAR_POS).sub(pos).normalize();
}

// Deterministic PRNG so scene layout is stable between renders/reloads.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Cheap 3D value noise + fbm, shared by planet and nebula shaders.
export const NOISE_GLSL = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
        mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
        mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
`;

// Stylized key-light direction for lit objects (planets, asteroids). It
// comes from the star, but with the depth component squashed so objects far
// down the path still get a side-lit terminator instead of flat front light.
export const KEY_LIGHT_Z = 0.2;
export function keyLightDir(pos, target = new THREE.Vector3()) {
  target.copy(STAR_POS).sub(pos);
  target.z *= KEY_LIGHT_Z;
  return target.normalize();
}

// Black-hole stretch amount for progress v: 0 → 1 over STRETCH with a long
// ease-in, so the first third is barely perceptible and it builds to the end.
// Every warp effect (DOM stretch, star streaks, speed lines, FOV) uses this.
export function stretchAmount(v, stretch) {
  const t = Math.min(1, Math.max(0, (v - stretch.start) / (stretch.end - stretch.start)));
  return Math.pow(t, 2.6);
}
