import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { LOW_POWER } from "./journey";
import { NOISE_GLSL, PALETTE } from "./scene/shared";

const nebulaTime = { value: 0 };

// Huge, faint, posterized dust clouds off to the sides of the path. Planes
// face +Z (the camera looks down -Z) and fade out when the camera gets close.
// Kept well off to the sides (nothing big behind the hero title) and faint.
const CLOUDS = [
  // One soft wisp at the lower-left edge of the hero shot.
  { pos: [-150, -70, -105], size: 150, a: PALETTE.purple, b: PALETTE.sage, seed: 3.3, opacity: 0.07 },
  { pos: [-230, 70, -150], size: 210, a: PALETTE.forest, b: PALETTE.sage, seed: 1.3, opacity: 0.08 },
  { pos: [240, -80, -230], size: 230, a: PALETTE.purple, b: "#a58bd6", seed: 4.1, opacity: 0.07 },
  { pos: [-210, -90, -330], size: 220, a: PALETTE.forest, b: PALETTE.purple, seed: 7.7, opacity: 0.08 },
  { pos: [220, 90, -420], size: 240, a: PALETTE.sage, b: PALETTE.forest, seed: 2.9, opacity: 0.065 },
  { pos: [-180, 130, -510], size: 260, a: PALETTE.purple, b: PALETTE.sage, seed: 9.4, opacity: 0.07 },
  { pos: [200, -120, -590], size: 240, a: PALETTE.forest, b: "#a58bd6", seed: 5.6, opacity: 0.065 },
];

const vertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const fragment = /* glsl */ `
uniform vec3 uA;
uniform vec3 uB;
uniform float uSeed;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
${NOISE_GLSL}
void main() {
  float r = length(vUv);
  float n = fbm(vec3(vUv * 1.7 + uSeed, uSeed + uTime * 0.015));
  float n2 = vnoise(vec3(vUv * 4.0 - uSeed, uTime * 0.03));
  float m = n * (1.0 - smoothstep(0.2, 1.0, r)) * 1.8 + n2 * 0.15 - 0.35;
  float lvl = floor(clamp(m, 0.0, 0.999) * 4.0) / 3.0; // posterize to 4 flat steps
  vec3 col = mix(uA, uB, step(0.5, lvl));
  col = mix(col, vec3(0.95, 0.93, 0.9), step(0.99, lvl) * 0.2);
  float d = distance(cameraPosition, vWorld);
  float fade = smoothstep(40.0, 140.0, d) * (1.0 - smoothstep(190.0, 310.0, d));
  float a = lvl * uOpacity * fade;
  if (a < 0.002) discard;
  gl_FragColor = vec4(col * a, 1.0);
  #include <colorspace_fragment>
}
`;

export default function Nebula() {
  const clouds = useMemo(
    () =>
      (LOW_POWER ? CLOUDS.filter((_, i) => i % 2 === 0) : CLOUDS).map((c) => ({
        ...c,
        material: new THREE.ShaderMaterial({
          uniforms: {
            uA: { value: new THREE.Color(c.a) },
            uB: { value: new THREE.Color(c.b) },
            uSeed: { value: c.seed },
            uOpacity: { value: c.opacity },
            uTime: nebulaTime,
          },
          vertexShader: vertex,
          fragmentShader: fragment,
          transparent: true,
          depthWrite: false,
          // Premultiplied output + additive: color * alpha is added on top.
          blending: THREE.AdditiveBlending,
        }),
      })),
    []
  );

  useFrame((state) => {
    nebulaTime.value = state.clock.elapsedTime;
  });

  return (
    <group>
      {clouds.map((c, i) => (
        <mesh key={i} position={c.pos} rotation={[0, 0, c.seed]} material={c.material} renderOrder={-2}>
          <planeGeometry args={[c.size, c.size]} />
        </mesh>
      ))}
    </group>
  );
}
