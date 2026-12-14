import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { layoutMode } from "./cardDom";
import * as THREE from "three";
import {
  LOW_POWER,
  journey,
  ramp,
  OUTRO_AT,
  stations,
  cameraPositionAt,
  cardPosition,
  planetPosition,
} from "./journey";
import { KEY_LIGHT_Z, PALETTE, STAR_POS, mulberry32 } from "./scene/shared";

// Sparse stylized low-poly rocks drifting along the route: noise-displaced
// icosahedrons, flat cel shading lit from the star, thin ink outline.
// Two draw calls total (rocks + outline hull), both InstancedMesh; tumbling
// and drifting happen in the vertex shader, so no per-frame CPU work.

const SCATTER = LOW_POWER ? 18 : 38;
const PER_CARD = LOW_POWER ? 2 : 4;
// Nothing in the hero's view: no rocks in the first stretch of the path.
const CLEAR_Z = -80;
// "Space haze": rocks fade out between HAZE.near and HAZE.far from the camera.
const HAZE = { near: 70, far: 115 };

// Rock tints: warm stone, cool slate, mossy grey, dusty violet.
const TINTS = ["#8b7e6c", "#6d7488", "#7c8b7e", "#7f6f8f"];

// Module-level clock (mutated per frame, outside React state).
const rockTime = { value: 0 };
const rockHero = { value: 0 };

const vertexShader = /* glsl */ `
attribute vec4 aSpin;   // tumble axis (xyz), angular speed (w)
attribute vec4 aDrift;  // phase, drift amplitude, tint index, unused
uniform float uTime;
uniform float uOutline; // outline pass only: hull push, in radians of view
uniform float uHero;    // 0 in the hero shot, 1 once the flight starts
varying vec3 vWorld;
varying float vTint;
varying float vFade;

vec3 rotAxis(vec3 v, vec3 k, float a) {
  float c = cos(a), s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}

void main() {
  float ang = uTime * aSpin.w + aDrift.x * 6.2831;
  vec3 pos = rotAxis(position, aSpin.xyz, ang);
  vec4 w = modelMatrix * instanceMatrix * vec4(pos, 1.0);
  // Slow floaty drift.
  float ph = aDrift.x * 6.2831;
  w.xyz += vec3(sin(uTime * 0.09 + ph), cos(uTime * 0.07 + ph * 1.3), sin(uTime * 0.05 + ph * 0.7)) * aDrift.y;
  vec4 mv = viewMatrix * w;
  if (uOutline > 0.0) {
    // Push along the smooth (radial) normal by a constant screen fraction.
    vec3 n = normalize(mat3(viewMatrix) * mat3(modelMatrix) * mat3(instanceMatrix) * normalize(pos));
    mv.xyz += n * (-mv.z) * uOutline;
  }
  vWorld = w.xyz;
  vTint = aDrift.z;
  vFade = (1.0 - smoothstep(${HAZE.near.toFixed(1)}, ${HAZE.far.toFixed(1)}, length(mv.xyz))) * uHero;
  if (vFade < 0.003) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  gl_Position = projectionMatrix * mv;
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 uStar;
uniform vec3 uTints[4];
uniform vec3 uNight;
varying vec3 vWorld;
varying float vTint;
varying float vFade;
void main() {
  // Flat facet normal from screen derivatives: crisp low-poly look.
  vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 L = uStar - vWorld;
  L.z *= ${KEY_LIGHT_Z.toFixed(3)};
  L = normalize(L);
  float ndl = dot(N, L);
  vec3 base = uTints[int(vTint + 0.5)];
  vec3 col = ndl > 0.55 ? base * 1.12
           : ndl > 0.08 ? base * 0.7
           : mix(base * 0.22, uNight, 0.45);
  gl_FragColor = vec4(col, vFade);
  #include <colorspace_fragment>
}
`;

const outlineFragment = /* glsl */ `
uniform vec3 uInk;
varying float vFade;
void main() {
  gl_FragColor = vec4(uInk, vFade);
  #include <colorspace_fragment>
}
`;

function rockGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  // Smooth function of position so shared corners move together.
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const d =
      1 +
      0.22 * Math.sin(v.x * 3.1 + 1.7) * Math.sin(v.y * 2.7 + 0.3) * Math.sin(v.z * 3.3 + 2.1) +
      0.14 * Math.sin(v.x * 6.3 + v.z * 4.1 + 0.9) +
      0.08 * Math.sin(v.y * 9.7 - v.x * 3.3);
    v.multiplyScalar(d);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Positions, scales and per-instance attributes for every rock.
// mode: card layout from cardDom.layoutMode ("split" = card in its half of
// a wide screen; "center"/"tall" = card centered on the screen).
function layout(mode) {
  const split = mode === "split";
  const rand = mulberry32(0xa57e01d);
  const rocks = [];
  const planets = stations.map((s) => ({ p: planetPosition(s, new THREE.Vector3()), r: s.radius * (s.rings ? 2.6 : 1.6) }));
  const cards = stations.map((s) => cardPosition(s, new THREE.Vector3()));
  const tmp = new THREE.Vector3();
  // A camera parked at each card's dwell, used to keep rocks off the card
  // while it's being read (approx. 16:9 framing; the card fills its half).
  const views = stations.map((s) => {
    const cam = new THREE.PerspectiveCamera(60, split ? 16 / 9 : 1, 0.1, 1500);
    cameraPositionAt(s.at, cam.position);
    cam.lookAt(cameraPositionAt(s.at + 0.02, new THREE.Vector3()));
    cam.updateMatrixWorld();
    const card = cardPosition(s, new THREE.Vector3());
    const cardDist = cam.position.distanceTo(card);
    // Card rect in NDC: its half of the screen, with a little margin.
    const sx = -s.side;
    const rect = split
      ? { x0: Math.min(sx * 0.02, sx * 1.05), x1: Math.max(sx * 0.02, sx * 1.05), y0: -0.85, y1: 0.75 }
      : { x0: -1.05, x1: 1.05, y0: -0.95, y1: 0.95 };
    return { s, cam, card, cardDist, sx, rect };
  });
  const ndc = new THREE.Vector3();
  const coversCard = (p) =>
    views.some((v) => {
      if (v.cam.position.distanceTo(p) > v.cardDist + 1) return false;
      ndc.copy(p).project(v.cam);
      if (ndc.z > 1) return false;
      return ndc.x > v.rect.x0 && ndc.x < v.rect.x1 && ndc.y > v.rect.y0 && ndc.y < v.rect.y1;
    });
  const clear = (p, minCard) =>
    planets.every((pl) => pl.p.distanceTo(p) > pl.r + 3) &&
    cards.every((c) => c.distanceTo(p) > minCard) &&
    !coversCard(p);

  // Scattered along the whole route, off the camera line.
  let guard = 0;
  while (rocks.length < SCATTER && guard++ < SCATTER * 20) {
    // Stop short of the outro point: its frame must be empty space so the
    // outro video can cut in seamlessly.
    const prog = 0.01 + rand() * (OUTRO_AT - 0.05);
    const center = cameraPositionAt(prog, new THREE.Vector3());
    const far = rand() < 0.12;
    const radial = far ? 55 + rand() * 45 : 9 + Math.pow(rand(), 0.8) * 34;
    const ang = rand() * Math.PI * 2;
    tmp.set(Math.cos(ang) * radial, Math.sin(ang) * radial * 0.7, (rand() - 0.5) * 8);
    const p = center.add(tmp);
    if (p.z > CLEAR_Z || !clear(p, 7)) continue;
    const size = far ? 1.6 + rand() * 2.2 : 0.3 + Math.pow(rand(), 2.4) * 1.4;
    rocks.push({ p, size, drift: 0.3 + rand() * 0.8 });
  }

  // Small clusters per card, placed just past the card's inner edge (toward
  // the screen center) and nearer than the card. While the camera is parked
  // at the dwell they sit beside the card; once you scroll on, near things
  // slide outward faster than the card does, so they sweep across it.
  // (Only for split layouts: a centered card has no inner edge to sweep from.)
  for (const v of split ? views : []) {
    for (let i = 0; i < PER_CARD; i++) {
      const depth = v.cardDist * (0.35 + rand() * 0.3);
      ndc.set(-v.sx * (0.04 + rand() * 0.2), -0.6 + rand() * 1.2, 0.5).unproject(v.cam);
      const p = v.cam.position.clone().add(ndc.sub(v.cam.position).normalize().multiplyScalar(depth));
      rocks.push({ p, size: 0.18 + rand() * 0.35, drift: 0.15 + rand() * 0.25 });
    }
  }

  const count = rocks.length;
  const matrices = new Float32Array(count * 16);
  const spin = new Float32Array(count * 4);
  const drift = new Float32Array(count * 4);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const axis = new THREE.Vector3();
  rocks.forEach((r, i) => {
    e.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
    q.setFromEuler(e);
    sc.set(r.size, r.size * (0.6 + rand() * 0.4), r.size * (0.65 + rand() * 0.35));
    m.compose(r.p, q, sc);
    m.toArray(matrices, i * 16);
    axis.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    // Slow tumble; small rocks spin a little faster.
    axis.toArray(spin, i * 4);
    spin[i * 4 + 3] = (0.04 + rand() * 0.12) / Math.sqrt(Math.max(r.size, 0.3));
    drift[i * 4] = rand();
    drift[i * 4 + 1] = r.drift;
    drift[i * 4 + 2] = Math.floor(rand() * TINTS.length);
  });
  return { count, matrices, spin, drift };
}

export default function Asteroids() {
  const mode = useThree((st) => layoutMode(st.size.width / Math.max(1, st.size.height)));
  const { rocks, outline } = useMemo(() => {
    const geo = rockGeometry();
    const { count, matrices, spin, drift } = layout(mode);
    geo.setAttribute("aSpin", new THREE.InstancedBufferAttribute(spin, 4));
    geo.setAttribute("aDrift", new THREE.InstancedBufferAttribute(drift, 4));

    const shared = { uTime: rockTime };
    const rockMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uHero: rockHero,
        uOutline: { value: 0 },
        uStar: { value: STAR_POS.clone() },
        uTints: { value: TINTS.map((c) => new THREE.Color(c)) },
        uNight: { value: new THREE.Color("#1b1630") },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
    });
    const inkMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uHero: rockHero,
        uOutline: { value: 0.0026 },
        uInk: { value: new THREE.Color(PALETTE.ink) },
      },
      vertexShader,
      fragmentShader: outlineFragment,
      side: THREE.BackSide,
      transparent: true,
    });

    const matrixAttr = new THREE.InstancedBufferAttribute(matrices, 16);
    const a = new THREE.InstancedMesh(geo, rockMat, count);
    a.instanceMatrix = matrixAttr;
    a.frustumCulled = false;
    const b = new THREE.InstancedMesh(geo, inkMat, count);
    b.instanceMatrix = matrixAttr;
    b.frustumCulled = false;
    return { rocks: a, outline: b };
  }, [mode]);

  useEffect(
    () => () => {
      rocks.geometry.dispose();
      rocks.material.dispose();
      outline.material.dispose();
    },
    [rocks, outline]
  );

  useFrame((state) => {
    rockTime.value = state.clock.elapsedTime;
    rockHero.value = ramp(journey.value, 0.004, 0.045);
  });

  return (
    <group>
      <primitive object={rocks} />
      <primitive object={outline} />
    </group>
  );
}
