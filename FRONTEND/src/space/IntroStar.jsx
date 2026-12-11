import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { INTRO_STAR } from "./journey";
import { NOISE_GLSL } from "./scene/shared";

// Billboard half-size in star radii. The quad reaches HALO radii from the
// center; everything (corona, flares, spikes) is drawn inside it.
// INTRO_STAR sits behind-left of the path start, so after the intro pan even
// the faintest outer ring stays outside the frame (away from the hero).
const HALO = 4.4;

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Illustrated star, in units of the star radius (x = 1 at the limb):
//   core      banded, slowly churning noise, warm white -> pale gold at the limb
//   limb      a thin gold ink line
//   flares    flickering prominences licking around the limb
//   corona    flat posterized rings with wavy, breathing edges
//   spikes    thin luminous diffraction spikes that slowly twinkle
const fragment = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
${NOISE_GLSL}

const float HALO = ${HALO.toFixed(2)};

// Anti-aliased "inside radius" step.
float inside(float x, float edge, float aa) {
  return 1.0 - smoothstep(edge - aa, edge + aa, x);
}

float spike(vec2 p, float ang, float len, float width) {
  vec2 d = vec2(cos(ang), sin(ang));
  float along = abs(dot(p, d));
  float across = abs(dot(p, vec2(-d.y, d.x)));
  float fall = clamp(1.0 - along / len, 0.0, 1.0);
  // Thin taper: narrower toward the tip.
  float w = width * (0.25 + 0.75 * fall);
  return smoothstep(w, w * 0.25, across) * fall * fall;
}

void main() {
  vec2 p = vUv * HALO;          // star-radius units
  float x = length(p);
  float a = atan(p.y, p.x);
  vec2 ca = vec2(cos(a), sin(a));
  float t = uTime;
  float aa = fwidth(x) * 1.2;

  // Seamless angular noise for wavy ring edges and flares.
  float wob1 = vnoise(vec3(ca * 2.5, t * 0.12)) - 0.5;
  float wob2 = vnoise(vec3(ca * 4.0 + 7.0, t * 0.18)) - 0.5;
  float breathe = sin(t * 0.6) * 0.03;

  vec4 col = vec4(0.0);

  // ---- Corona: flat rings, outermost first --------------------------------
  vec3 cWhite = vec3(1.0, 0.99, 0.95);
  vec3 cWarm = vec3(1.0, 0.96, 0.84);
  vec3 cCream = vec3(1.0, 0.87, 0.56);
  vec3 cGold = vec3(1.0, 0.78, 0.42);
  vec3 cAmber = vec3(1.0, 0.62, 0.3);

  float r5 = HALO * 0.98;
  float outerFade = 1.0 - smoothstep(3.6, r5, x);
  col = mix(col, vec4(cAmber, 0.42 * outerFade), inside(x, r5, aa));
  col = mix(col, vec4(cGold, 0.82), inside(x, 3.6 + wob2 * 0.35 + breathe, aa));
  col = mix(col, vec4(cCream, 0.97), inside(x, 3.0 + wob1 * 0.3 + breathe, aa));
  col = mix(col, vec4(cWarm, 1.0), inside(x, 2.45 + wob2 * 0.22 + breathe, aa));
  col = mix(col, vec4(cWhite, 1.0), inside(x, 1.85 + wob1 * 0.16, aa));

  // ---- Prominences / flares ----------------------------------------------
  float f1 = vnoise(vec3(ca * 6.0, t * 0.35));
  float f2 = vnoise(vec3(ca * 13.0 + 3.0, t * 0.7 + 4.0));
  float flick = 0.85 + 0.15 * sin(t * 3.1 + a * 5.0);
  float h = (pow(f1, 3.0) * 0.75 + pow(f2, 4.0) * 0.35) * flick;
  // A tongue's tip bends sideways a little as it rises.
  float flareEdge = 1.0 + h;
  float flare = inside(x, flareEdge, aa) * step(0.98, x);
  float flareCore = inside(x, 1.0 + h * 0.55, aa) * step(0.98, x);
  col = mix(col, vec4(1.0, 0.8, 0.52, 1.0), flare);
  col = mix(col, vec4(1.0, 0.92, 0.72, 1.0), flareCore);

  // ---- Limb ink line + core ----------------------------------------------
  float isCore = inside(x, 1.0, aa);
  float limbLine = inside(x, 1.035, aa) * (1.0 - isCore);
  col = mix(col, vec4(0.98, 0.72, 0.4, 1.0), limbLine);

  // Slow banded churn: domain-warped noise over the (curved) surface.
  float z = sqrt(max(0.0, 1.0 - x * x));
  vec3 sp = vec3(p, z);
  vec3 q = sp * 2.2 + vec3(0.0, 0.0, t * 0.04);
  float warp = fbm(q + vec3(t * 0.03, -t * 0.02, 0.0));
  float n = fbm(q * 1.6 + warp * 1.8);
  float level = n * 0.75 + pow(x, 5.0) * 0.55;   // limb darkening toward gold
  float band = floor(clamp(level, 0.0, 0.999) * 4.0);
  vec3 surf = band < 1.5 ? vec3(1.0, 0.995, 0.97)
            : band < 2.5 ? vec3(1.0, 0.96, 0.85)
            : vec3(1.0, 0.89, 0.66);
  col = mix(col, vec4(surf, 1.0), isCore);

  // ---- Diffraction spikes (additive light) ---------------------------------
  float rot = t * 0.015;
  float sp1 = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float len = 4.1 * (0.86 + 0.14 * sin(t * 0.9 + fi * 1.7));
    sp1 += spike(p, rot + fi * 1.5708, len, 0.035);
  }
  float sp2 = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float tw = 0.5 + 0.5 * sin(t * 1.3 + fi * 2.3);
    sp2 += spike(p, -rot * 1.4 + 0.7854 + fi * 1.5708, 2.9 * (0.75 + 0.25 * tw), 0.022) * (0.35 + 0.65 * tw);
  }
  float spikes = clamp(sp1 + sp2 * 0.7, 0.0, 1.0) * (1.0 - isCore);
  col.rgb = mix(col.rgb, vec3(1.0, 0.98, 0.92), spikes);
  col.a = max(col.a, spikes);

  if (col.a < 0.003) discard;
  gl_FragColor = col;
  #include <colorspace_fragment>
}
`;

// The big bright toon star the camera stares into at load. It is also the
// scene's sun (planets and asteroids take their light direction from it).
export default function IntroStar() {
  const ref = useRef(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
      }),
    []
  );

  useFrame((state) => {
    const m = ref.current;
    if (!m) return;
    m.quaternion.copy(state.camera.quaternion);
    m.material.uniforms.uTime.value = state.clock.elapsedTime;
  });

  const size = INTRO_STAR.radius * HALO * 2;
  return (
    <mesh ref={ref} position={INTRO_STAR.position} material={material} renderOrder={1} frustumCulled={false}>
      <planeGeometry args={[size, size]} />
    </mesh>
  );
}
