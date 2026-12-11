import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { journey, planetPosition, ramp, stationPhase } from "./journey";
import { NOISE_GLSL, PALETTE, hashString, keyLightDir } from "./scene/shared";
import { toonGradient } from "./scene/toonGradient";

const SEGMENTS = 64;
// The shell mesh that draws the ink outline + atmosphere sits just outside
// the planet; its visuals are computed analytically from the true sphere,
// so they line up exactly with the silhouette.
const SHELL = 1.12;
const ATMO = 0.035; // atmosphere thickness, in planet radii

// Surface pattern per section; unknown ids fall back to a hash.
//   0 continents + oceans + ice caps + drifting clouds
//   1 gas giant: latitude bands + a big storm
//   2 cratered moon-like world
//   3 swirling marbled giant
const PATTERNS = { experience: 0, work: 1, skills: 2, podcast: 3 };
const MOONS = { experience: true, skills: true };

// "Space haze": a planet is invisible beyond HAZE.far units from the camera
// and fades in by HAZE.near, so only the next planet ever appears ahead.
// Planets also stay hidden in the hero shot (progress ~0) to keep it clean.
const HAZE = { near: 125, far: 190 };
const HERO_CLEAR = { start: 0.004, end: 0.045 };

const planetVertex = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vWorld;
void main() {
  vObj = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const planetFragment = /* glsl */ `
uniform vec3 uShade;
uniform vec3 uBase;
uniform vec3 uLight;
uniform vec3 uAccent;
uniform vec3 uSand;
uniform vec3 uSun;     // world-space key light direction
uniform vec3 uSunObj;  // same, in the planet's spinning object space
uniform float uPattern;
uniform float uSeed;
uniform float uTime;
uniform float uFade;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vWorld;
${NOISE_GLSL}

vec3 rotY(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}

// Cellular craters: returns (distance to nearest crater center / its radius,
// and the direction from the center) via out params.
float crater(vec3 x, out vec3 dir) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  float best = 9.0;
  dir = vec3(0.0);
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int l = -1; l <= 1; l++) {
    vec3 g = vec3(float(l), float(j), float(k));
    vec3 c = i + g;
    vec3 o = vec3(hash3(c), hash3(c + 17.3), hash3(c + 41.7));
    float rad = 0.22 + 0.3 * hash3(c + 5.1);
    vec3 d = g + o - f;
    float dd = length(d) / rad;
    // Some cells have no crater.
    if (hash3(c + 9.9) > 0.55) dd = 9.0;
    if (dd < best) { best = dd; dir = -d; }
  }
  return best;
}

void main() {
  vec3 p = normalize(vObj);
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  float lambert = dot(N, uSun);

  vec3 albedo = uBase;
  float bump = 0.0;       // nudges the lighting band locally (crater walls)
  float cloud = 0.0;
  float shadowMul = 1.0;  // cloud shadows on the ground

  if (uPattern < 0.5) {
    // --- Continents & oceans --------------------------------------------
    float n = fbm(p * 1.9 + uSeed) + 0.18 * vnoise(p * 7.0 - uSeed);
    float land = step(0.56, n);
    float coast = step(0.535, n) - land;
    float high = step(0.68, n);
    vec3 ocean = mix(uShade, vec3(0.08, 0.22, 0.32), 0.55);
    vec3 shallow = mix(ocean, uLight, 0.22);
    albedo = mix(ocean, shallow, coast);
    albedo = mix(albedo, uBase, land);
    albedo = mix(albedo, mix(uBase, uLight, 0.55), high);
    albedo = mix(albedo, uAccent, step(0.565, n) * (1.0 - step(0.585, n)) * 0.6); // sandy shore line
    // Polar ice caps with ragged edges.
    float cap = step(0.8 + 0.08 * (vnoise(p * 6.0 + uSeed) - 0.5), abs(p.y));
    albedo = mix(albedo, uSand, cap);
    // Separate, slowly rotating cloud layer + its shadow.
    vec3 pc = rotY(p, uTime * 0.025);
    float cn = fbm(vec3(pc.x * 2.4, pc.y * 5.0, pc.z * 2.4) + 3.0);
    cloud = step(0.6, cn);
    vec3 ps = rotY(p, uTime * 0.025 - 0.05);
    float sn = fbm(vec3(ps.x * 2.4, ps.y * 5.0, ps.z * 2.4) + 3.0);
    shadowMul = 1.0 - step(0.6, sn) * (1.0 - cloud) * 0.3;
  } else if (uPattern < 1.5) {
    // --- Gas giant ------------------------------------------------------
    float lat = p.y;
    float turb = fbm(vec3(p.x * 3.0, p.y * 9.0, p.z * 3.0) + uSeed + vec3(uTime * 0.01, 0.0, 0.0));
    float l = lat * 7.0 + (turb - 0.5) * 1.3;
    float idx = mod(floor(l), 5.0);
    albedo = idx < 0.5 ? uLight
           : idx < 1.5 ? uBase
           : idx < 2.5 ? mix(uBase, uShade, 0.45)
           : idx < 3.5 ? mix(uLight, uSand, 0.4)
           : mix(uBase, uAccent, 0.35);
    // Thin dark lines between some bands.
    float fl = fract(l);
    albedo = mix(albedo, uShade, step(0.94, fl) * step(2.5, idx) * 0.7);
    // The big storm: banded oval with a swirl inside.
    vec3 sc = normalize(vec3(0.75, -0.32, 0.55));
    vec3 dv = p - sc;
    float e = length(vec2(length(dv.xz) * 0.62, dv.y * 1.35));
    float swirl = sin(e * 40.0 + (dv.y + dv.x) * 6.0 - uTime * 0.25);
    float storm = step(e, 0.2);
    albedo = mix(albedo, mix(uShade, uBase, 0.35), storm);
    albedo = mix(albedo, uLight, storm * step(e, 0.14) * step(0.3, swirl));
    albedo = mix(albedo, uAccent, step(e, 0.06));
    albedo = mix(albedo, uSand, step(0.19, e) * step(e, 0.215));
  } else if (uPattern < 2.5) {
    // --- Cratered world -------------------------------------------------
    float m = fbm(p * 3.0 + uSeed);
    albedo = mix(uBase, mix(uBase, uLight, 0.45), step(0.55, m));
    albedo = mix(albedo, uShade, step(m, 0.36) * 0.5);   // dark maria
    vec3 sunT = uSunObj - p * dot(uSunObj, p); // light direction along the surface
    vec3 bdir;
    vec3 cdir;
    float cBig = crater(p * 3.2 + uSeed, bdir);
    float cSmall = crater(p * 8.0 - uSeed, cdir);
    // Bowl: the wall facing the light is lit, the one facing away shadowed.
    float side = dot(normalize(bdir + 1e-5), sunT);
    if (cBig < 1.0) {
      albedo = mix(albedo, mix(uShade, uBase, 0.5), 0.6);
      bump = cBig > 0.55 ? (side > 0.0 ? -1.0 : 1.0) : 0.0;
    } else if (cBig < 1.15) {
      albedo = mix(albedo, uLight, 0.6); // raised rim
    }
    float sideS = dot(normalize(cdir + 1e-5), sunT);
    if (cSmall < 1.0) bump += sideS > 0.0 ? -0.6 : 0.4;
    // Sparse bright ray craters.
    albedo = mix(albedo, uSand, step(cSmall, 0.25) * 0.5);
  } else {
    // --- Marbled swirls ---------------------------------------------------
    vec3 q = p * 1.6 + uSeed;
    float w1 = fbm(q + vec3(0.0, uTime * 0.01, 0.0));
    float w2 = fbm(q + vec3(5.2, 1.3, 2.8) - uTime * 0.008);
    float s = fbm(vec3(p.x * 1.5, p.y * 4.0, p.z * 1.5) + vec3(w1, w2, w1) * 3.2);
    float lv = floor(clamp(s, 0.0, 0.999) * 5.0);
    albedo = lv < 1.5 ? uShade
           : lv < 2.5 ? uBase
           : lv < 3.5 ? mix(uBase, uLight, 0.55)
           : uLight;
    // Thin accent filaments at band edges.
    float fs = fract(s * 5.0);
    albedo = mix(albedo, uAccent, step(0.93, fs) * 0.75);
  }

  // ---- Toon lighting: 4 crisp bands with an AA'd terminator --------------
  float lw = fwidth(lambert) * 1.2;
  float b1 = smoothstep(-0.02 - lw, -0.02 + lw, lambert);  // terminator
  float b2 = smoothstep(0.28 - lw, 0.28 + lw, lambert);
  float b3 = smoothstep(0.62 - lw, 0.62 + lw, lambert);
  float level = b1 + b2 + b3 + bump * b1;
  level = clamp(level, 0.0, 3.0);
  vec3 night = mix(albedo * 0.16, uShade * 0.35 + vec3(0.01, 0.015, 0.04), 0.5);
  vec3 col = level < 1.0 ? mix(night, albedo * 0.62, level)
           : level < 2.0 ? mix(albedo * 0.62, albedo * 0.86, level - 1.0)
           : mix(albedo * 0.86, albedo * 1.06, level - 2.0);
  col *= shadowMul;

  // Clouds sit above the surface: their own (brighter) toon bands.
  vec3 cloudCol = mix(uSand * 0.18, uSand * (0.7 + 0.3 * b3), b1);
  col = mix(col, cloudCol, cloud * 0.92);

  // ---- Atmosphere rim (fresnel), thin and lit from the sun side ---------
  float fres = 1.0 - max(dot(N, V), 0.0);
  float rim = smoothstep(0.86, 0.89, fres) * 0.45;
  float rimLit = smoothstep(-0.25, 0.35, lambert);
  col = mix(col, uLight * 1.05, rim * rimLit);

  gl_FragColor = vec4(col, uFade);
  #include <colorspace_fragment>
}
`;

// One shell mesh per planet draws both the ink outline and the atmosphere.
// For each pixel it computes the view ray's closest approach to the planet
// center, so the outline is an even ~2px line exactly on the silhouette and
// the atmosphere is a thin band hugging it (no offset halos).
const shellVertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vCenter;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const shellFragment = /* glsl */ `
uniform vec3 uInk;
uniform vec3 uAtmo;
uniform vec3 uSun;
uniform float uRadius;
uniform float uFade;
uniform float uAtmoW;
varying vec3 vWorld;
varying vec3 vCenter;
void main() {
  vec3 rd = normalize(vWorld - cameraPosition);
  vec3 oc = vCenter - cameraPosition;
  float tc = dot(oc, rd);
  vec3 closest = cameraPosition + rd * tc - vCenter;
  float d = length(closest);
  float px = fwidth(d);
  float ink = 1.6 * px;
  if (d < uRadius - ink * 0.6) discard;

  // Ink line straddling the silhouette.
  float inkA = 1.0 - smoothstep(uRadius + ink - px * 0.5, uRadius + ink + px * 0.5, d);
  // Atmosphere: two flat bands, brighter on the day side.
  float u = (d - uRadius - ink) / (uRadius * uAtmoW);
  float day = smoothstep(-0.35, 0.5, dot(closest / max(d, 1e-4), uSun));
  float band = (1.0 - smoothstep(0.42, 0.42 + px / (uRadius * uAtmoW), u)) * 0.55
             + (1.0 - smoothstep(1.0 - px / (uRadius * uAtmoW), 1.0, u)) * 0.25;
  float atmoA = band * (0.08 + 0.92 * day) * step(0.0, u);
  float a = max(inkA, atmoA);
  if (a < 0.004) discard;
  vec3 col = inkA > 0.0 ? mix(uAtmo, uInk, inkA / a) : uAtmo;
  gl_FragColor = vec4(col, a * uFade);
  #include <colorspace_fragment>
}
`;

const ringVertex = /* glsl */ `
varying float vR;
varying vec3 vWorld;
void main() {
  vR = length(position.xy);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const ringFragment = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uLight;
uniform vec3 uAccent;
uniform vec3 uShade;
uniform vec3 uSand;
uniform vec3 uSun;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uFade;
uniform float uInner;
uniform float uOuter;
varying float vR;
varying vec3 vWorld;

float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }

void main() {
  float t = (vR - uInner) / (uOuter - uInner);
  float aa = fwidth(t);
  // Ringlets: many thin flat bands of varying density.
  float k = floor(t * 46.0);
  float dens = 0.45 + 0.55 * h1(k);
  vec3 col = mix(uBase, uLight, step(0.5, h1(k + 3.0)));
  col = mix(col, uSand, step(0.82, h1(k + 7.0)) * 0.6);
  // Broad zones: faint inner "C" ring, bright "B" ring, Cassini gap, "A" ring
  // with a thin Encke gap, accent edge.
  float a = 0.0;
  if (t < 0.2) { a = 0.22; col = mix(col, uShade, 0.4); }
  else if (t < 0.56) { a = 0.82; col = mix(col, uLight, 0.3); }
  else if (t < 0.63) { a = 0.06; }
  else if (t < 0.85) a = 0.62;
  else if (t < 0.865) a = 0.0;
  else { a = 0.5; col = mix(col, uAccent, 0.45); }
  a *= dens;
  // Soft outer/inner edges (anti-aliased).
  a *= smoothstep(0.0, aa * 2.0, t) * (1.0 - smoothstep(1.0 - aa * 2.0, 1.0, t));

  // Planet's shadow on the ring (cylinder away from the sun).
  vec3 toC = uCenter - vWorld;
  float along = dot(toC, uSun);
  float sd = length(toC - uSun * along);
  float shadow = step(0.0, along) * (1.0 - smoothstep(uRadius * 0.97, uRadius * 1.0, sd));
  col *= 1.0 - shadow * 0.72;

  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a * uFade);
  #include <colorspace_fragment>
}
`;

// Shared clock for every planet surface (module-level: mutated per frame).
const planetTime = { value: 0 };


export default function Planet({ station }) {
  const group = useRef(null);
  const spinner = useRef(null);
  const moonPivot = useRef(null);
  const surfaceRef = useRef(null);
  const moonRef = useRef(null);
  const moonInkRef = useRef(null);
  const spin = useRef(0);
  const tmp = useRef(null);
  if (tmp.current == null) tmp.current = { q: new THREE.Quaternion(), cam: new THREE.Vector3() };

  const data = useMemo(() => {
    const seed = hashString(station.id);
    const base = planetPosition(station, new THREE.Vector3());
    const sun = keyLightDir(base);
    const c = station.colors;
    const pattern = PATTERNS[station.id] ?? seed % 4;
    const r = station.radius;
    const fade = { value: 0 };

    const surface = new THREE.ShaderMaterial({
      uniforms: {
        uShade: { value: new THREE.Color(c.shade) },
        uBase: { value: new THREE.Color(c.base) },
        uLight: { value: new THREE.Color(c.light) },
        uAccent: { value: new THREE.Color(c.accent) },
        uSand: { value: new THREE.Color(PALETTE.sand) },
        uSun: { value: sun },
        uSunObj: { value: sun.clone() },
        uPattern: { value: pattern },
        uSeed: { value: (seed % 1000) / 100 },
        uTime: planetTime,
        uFade: fade,
      },
      vertexShader: planetVertex,
      fragmentShader: planetFragment,
      transparent: true,
    });

    const shell = new THREE.ShaderMaterial({
      uniforms: {
        uInk: { value: new THREE.Color(PALETTE.ink) },
        uAtmo: { value: new THREE.Color(c.light) },
        uSun: { value: sun },
        uRadius: { value: r },
        uAtmoW: { value: pattern === 2 ? ATMO * 0.5 : ATMO },
        uFade: fade,
      },
      vertexShader: shellVertex,
      fragmentShader: shellFragment,
      transparent: true,
      depthWrite: false,
    });

    const inner = r * 1.35;
    const outer = r * 2.3;
    const ring = station.rings
      ? new THREE.ShaderMaterial({
          uniforms: {
            uBase: { value: new THREE.Color(c.base) },
            uLight: { value: new THREE.Color(c.light) },
            uAccent: { value: new THREE.Color(c.accent) },
            uShade: { value: new THREE.Color(c.shade) },
            uSand: { value: new THREE.Color(PALETTE.sand) },
            uSun: { value: sun },
            uCenter: { value: base.clone() },
            uRadius: { value: r },
            uInner: { value: inner },
            uOuter: { value: outer },
            uFade: fade,
          },
          vertexShader: ringVertex,
          fragmentShader: ringFragment,
          side: THREE.DoubleSide,
          transparent: true,
        })
      : null;

    const moon = MOONS[station.id]
      ? new THREE.MeshToonMaterial({ color: c.accent, gradientMap: toonGradient(3), transparent: true })
      : null;

    const moonInk = moon
      ? new THREE.MeshBasicMaterial({ color: PALETTE.ink, side: THREE.BackSide, transparent: true })
      : null;

    return {
      base,
      moonInk,
      sun,
      surface,
      shell,
      ring,
      moon,
      inner,
      outer,
      seed,
      tilt: [0.35 + (seed % 7) * 0.04, 0, ((seed >> 3) % 9) * 0.05 - 0.2],
      spinSpeed: 0.035 + (seed % 5) * 0.008,
    };
  }, [station]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const phase = stationPhase(journey.value, station);
    const away = Math.min(Math.max(phase, 0), 12);
    spin.current += dt * data.spinSpeed * (1 + away * 0.15);
    planetTime.value = t;
    if (spinner.current) {
      spinner.current.rotation.y = spin.current;
      // Light direction in the spinning surface's object space (craters).
      spinner.current.getWorldQuaternion(tmp.current.q).invert();
      data.surface.uniforms.uSunObj.value.copy(data.sun).applyQuaternion(tmp.current.q);
    }
    if (group.current) {
      // Once passed, the planet drifts gently outward and away.
      group.current.position.set(
        data.base.x + station.side * away * 1.2,
        data.base.y + Math.sin(t * 0.25 + data.seed) * 0.5 + away * 0.4,
        data.base.z
      );
    }
    if (data.ring && group.current) data.ring.uniforms.uCenter.value.copy(group.current.position);
    if (moonPivot.current) moonPivot.current.rotation.y = t * 0.12;

    // Space haze + clean hero.
    if (group.current && surfaceRef.current) {
      const dist = state.camera.position.distanceTo(group.current.position);
      const f =
        (1 - ramp(dist, HAZE.near, HAZE.far)) * ramp(journey.value, HERO_CLEAR.start, HERO_CLEAR.end);
      surfaceRef.current.material.uniforms.uFade.value = f;
      group.current.visible = f > 0.003;
      if (moonRef.current) moonRef.current.material.opacity = f;
      if (moonInkRef.current) moonInkRef.current.material.opacity = f;
    }
  });

  const r = station.radius;
  return (
    <group ref={group} position={data.base} visible={false}>
      <group rotation={data.tilt}>
        <group ref={spinner}>
          <mesh ref={surfaceRef} material={data.surface}>
            <sphereGeometry args={[r, SEGMENTS, SEGMENTS / 2 + 8]} />
          </mesh>
        </group>
        {data.ring && (
          <mesh material={data.ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
            <ringGeometry args={[data.inner, data.outer, 128, 1]} />
          </mesh>
        )}
        {data.moon && (
          <group ref={moonPivot} rotation={[0.25, 0, 0]}>
            <group position={[r * 2.1, 0, 0]}>
              <mesh ref={moonRef} material={data.moon}>
                <sphereGeometry args={[r * 0.17, 20, 20]} />
              </mesh>
              <mesh ref={moonInkRef} material={data.moonInk} scale={1.07}>
                <sphereGeometry args={[r * 0.17, 16, 16]} />
              </mesh>
            </group>
          </group>
        )}
      </group>
      <mesh material={data.shell} scale={SHELL} renderOrder={3}>
        <sphereGeometry args={[r, 48, 32]} />
      </mesh>
    </group>
  );
}
