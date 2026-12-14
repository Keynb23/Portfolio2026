import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { JOURNEY_LENGTH, LOW_POWER } from "./journey";
import { PALETTE, mulberry32 } from "./scene/shared";

// FALLBACK ONLY: drawn when the Blender skybox (see Skybox.jsx) can't load.
// Static on purpose: no twinkle, no turning sparkles.

const STAR_COUNT = LOW_POWER ? 1400 : 4200;
const SPARKLE_COUNT = LOW_POWER ? 50 : 140;
const Z_NEAR = 50;
const Z_FAR = -(JOURNEY_LENGTH + 200);

const starUniforms = { uPixelRatio: { value: 1 } };

// Shared vertex logic: point size shrinks with distance, faint when tiny.
const vertex = (sizeScale, minSize) => /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aSeed;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
varying float vSeed;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(-mv.z, 0.001);
  float size = aSize * uPixelRatio * (${sizeScale.toFixed(1)} / depth);
  vAlpha = clamp(size / ${minSize.toFixed(1)}, 0.0, 1.0) * smoothstep(900.0, 450.0, depth);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(max(size, ${minSize.toFixed(1)}), 96.0);
  vColor = aColor;
  vSeed = aSeed;
}
`;

// Round soft-but-posterized dots.
const dotFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float a = step(r, 0.45) + (1.0 - step(r, 0.45)) * (1.0 - smoothstep(0.45, 1.0, r)) * 0.35;
  a *= vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}
`;

// Chunky 4-point "illustrated" sparkles (astroid shape), each at a fixed angle.
const sparkleFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vSeed;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float ang = vSeed * 6.28;
  float c = cos(ang), s = sin(ang);
  q = mat2(c, -s, s, c) * q;
  float d = pow(abs(q.x), 0.6667) + pow(abs(q.y), 0.6667);
  float edge = fwidth(d);
  float fill = 1.0 - smoothstep(0.62 - edge, 0.62 + edge, d);
  float core = 1.0 - smoothstep(0.08, 0.12, length(q));
  vec3 col = mix(vColor, vec3(1.0), core);
  float a = max(fill, core) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

function buildGeometry(count, seed, sizeRange, colors, minRadius, maxRadius) {
  const rand = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const seeds = new Float32Array(count);
  const palette = colors.map(([hex, weight]) => [new THREE.Color(hex), weight]);
  const total = palette.reduce((s, [, w]) => s + w, 0);
  for (let i = 0; i < count; i++) {
    const ang = rand() * Math.PI * 2;
    // sqrt bias spreads stars evenly over the tube's cross-section.
    const r = minRadius + Math.sqrt(rand()) * (maxRadius - minRadius);
    pos[i * 3] = Math.cos(ang) * r;
    pos[i * 3 + 1] = Math.sin(ang) * r * 0.75;
    pos[i * 3 + 2] = Z_NEAR + rand() * (Z_FAR - Z_NEAR);
    let pick = rand() * total;
    let c = palette[0][0];
    for (const [pc, w] of palette) {
      if ((pick -= w) <= 0) {
        c = pc;
        break;
      }
    }
    col.set([c.r, c.g, c.b], i * 3);
    size[i] = sizeRange[0] + Math.pow(rand(), 2.5) * (sizeRange[1] - sizeRange[0]);
    seeds[i] = rand();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  return g;
}

function makeMaterial(vertexShader, fragmentShader) {
  return new THREE.ShaderMaterial({
    uniforms: starUniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export default function Starfield() {
  const { stars, sparkles } = useMemo(() => {
    const starColors = [
      ["#ffffff", 5],
      [PALETTE.sand, 3],
      [PALETTE.sage, 2],
      [PALETTE.gold, 0.6],
    ];
    const sparkleColors = [
      [PALETTE.sand, 3],
      [PALETTE.sage, 2],
      [PALETTE.gold, 1],
    ];
    return {
      stars: {
        geometry: buildGeometry(STAR_COUNT, 1337, [1, 4.5], starColors, 10, 170),
        material: makeMaterial(vertex(70, 1.2), dotFragment),
      },
      sparkles: {
        geometry: buildGeometry(SPARKLE_COUNT, 4242, [6, 14], sparkleColors, 25, 150),
        material: makeMaterial(vertex(160, 3.0), sparkleFragment),
      },
    };
  }, []);

  useFrame((state) => {
    starUniforms.uPixelRatio.value = state.gl.getPixelRatio();
  });

  return (
    <group>
      <points geometry={stars.geometry} material={stars.material} frustumCulled={false} />
      <points geometry={sparkles.geometry} material={sparkles.material} frustumCulled={false} />
    </group>
  );
}
