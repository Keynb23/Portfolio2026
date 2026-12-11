import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { journey, STRETCH, LOW_POWER } from "./journey";
import { starUniforms } from "./scene/starUniforms";
import { mulberry32, stretchAmount } from "./scene/shared";

// The black hole itself is invisible: you only feel it. Rendered INSIDE the
// R3F <Canvas>. Each frame, with s = stretchAmount (0 → 1 over STRETCH, a
// long ease-in: barely perceptible for the first third):
//   - stars elongate toward the vanishing point (starUniforms.uStretch)
//   - the camera FOV widens 60 → ~100
//   - toon "speed lines" (tapered comet spikes) rush past in a tube around
//     the camera, lengthening and swirling slightly as you're pulled in.

const BASE_FOV = 60;
const MAX_FOV = 100;
const COUNT = LOW_POWER ? 140 : 420;
const DEPTH = 160; // how far ahead (camera-space -Z) streaks spawn

// Toon palette: white, sage, sand, hot orange.
const PALETTE = ["#ffffff", "#9cbfa3", "#f1eee7", "#ff7a2f"].map((c) => new THREE.Color(c));

const vertexShader = /* glsl */ `
  attribute vec2 aCorner;   // x: side (-1..1) at the head, y: 0 head / 1 tail
  attribute vec4 aLine;     // angle, radius, phase (0..1), speed
  attribute vec3 aColor;
  uniform float uTravel; // integrated travel distance (CPU), so speed changes never jump
  uniform float uSwirl;  // integrated swirl angle
  uniform float uS;
  uniform float uDepth;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float s = uS;
    // Streaks swirl a little as the pull grows: a hint of a vortex.
    float angle = aLine.x + uSwirl * (0.7 + 0.3 * aLine.w);
    // The tube tightens slightly, so everything is drawn toward the center.
    float radius = aLine.y * (1.0 - 0.35 * s);
    // Head travels from far (-uDepth) toward the camera, then wraps.
    float headZ = -uDepth + mod(aLine.z * uDepth + uTravel * aLine.w, uDepth) - 1.5;
    float len = (1.0 + aLine.w * 3.0) * (0.5 + 38.0 * s);
    float z = headZ - aCorner.y * len;

    vec2 dir = vec2(cos(angle), sin(angle));
    vec2 tangent = vec2(-dir.y, dir.x);
    float width = (0.035 + 0.05 * aLine.w) * (1.0 - aCorner.y);
    vec2 xy = dir * radius + tangent * aCorner.x * width;

    // Positions are already in camera space: skip the model-view matrix so
    // the streaks are always glued around the camera.
    gl_Position = projectionMatrix * vec4(xy, z, 1.0);

    float nearFade = smoothstep(0.0, 6.0, -headZ);
    float farFade = 1.0 - smoothstep(uDepth * 0.6, uDepth, -headZ);
    vColor = aColor;
    vAlpha = min(1.0, s * 1.6) * nearFade * farFade * (1.0 - aCorner.y);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    // Banded (cel-shaded) falloff along the streak instead of a smooth fade.
    float a = floor(vAlpha * 4.0 + 0.5) / 4.0;
    if (a <= 0.0) discard;
    gl_FragColor = vec4(vColor * a, a);
  }
`;

// Module-level so useFrame can mutate them freely (no React state involved).
const warpUniforms = {
  uTravel: { value: 0 },
  uSwirl: { value: 0 },
  uS: { value: 0 },
  uDepth: { value: DEPTH },
};

function createSpeedLineGeometry() {
  const rand = mulberry32(0xb1ac4);
  const geo = new THREE.InstancedBufferGeometry();
  // One tapered triangle per streak: two head corners and a tail point.
  const corners = new Float32Array([-1, 0, 1, 0, 0, 1]);
  geo.setAttribute("aCorner", new THREE.BufferAttribute(corners, 2));
  // Dummy position attribute (three needs one to compute draw counts).
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));

  const lines = new Float32Array(COUNT * 4);
  const colors = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    lines[i * 4 + 0] = rand() * Math.PI * 2;
    lines[i * 4 + 1] = 2.5 + Math.pow(rand(), 0.6) * 14;
    lines[i * 4 + 2] = rand();
    lines[i * 4 + 3] = 0.4 + rand() * 0.9;
    // Mostly white/sage/sand, with occasional hot orange.
    const pick = rand() < 0.12 ? 3 : Math.floor(rand() * 3);
    PALETTE[pick].toArray(colors, i * 3);
  }
  geo.setAttribute("aLine", new THREE.InstancedBufferAttribute(lines, 4));
  geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(colors, 3));
  geo.instanceCount = COUNT;
  return geo;
}

function createSpeedLineMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: warpUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
}

export default function BlackHoleWarp() {
  const geometry = useMemo(() => createSpeedLineGeometry(), []);
  const material = useMemo(() => createSpeedLineMaterial(), []);
  const meshRef = useRef(null);
  const fovTouched = useRef(false);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      starUniforms.uStretch.value = 0;
    },
    [geometry, material],
  );

  useFrame((state, delta) => {
    const camera = state.camera;
    const s = stretchAmount(journey.value, STRETCH);

    starUniforms.uStretch.value = s;

    warpUniforms.uS.value = s;
    const dt = Math.min(delta, 0.1);
    warpUniforms.uTravel.value = (warpUniforms.uTravel.value + dt * (14 + 110 * s)) % 1e5;
    warpUniforms.uSwirl.value += dt * 0.12 * s;
    if (meshRef.current) meshRef.current.visible = s > 0.001;

    // FOV widens with the (already eased-in) stretch amount.
    // Only touch the camera while the warp is active, then restore once.
    if (camera.isPerspectiveCamera) {
      if (s > 0) {
        const fov = BASE_FOV + (MAX_FOV - BASE_FOV) * s;
        if (Math.abs(camera.fov - fov) > 0.01) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
        fovTouched.current = true;
      } else if (fovTouched.current) {
        camera.fov = BASE_FOV;
        camera.updateProjectionMatrix();
        fovTouched.current = false;
      }
    }
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={10}
      visible={false}
    />
  );
}
