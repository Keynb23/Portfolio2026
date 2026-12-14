import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { animate, stagger } from "animejs";
import { journey, stations, ramp } from "./journey";
import { computeCardLayout, computeHintPose, cardWorld } from "./cardLayout";
import { hosts, HINT, DESIGN, DISTANCE_FACTOR } from "./cardDom";

// The station cards (and the lock hint) as real objects in the scene.
//
// The HTML itself is rendered by CardPortals (main React tree) into `hosts`;
// here we mount those hosts in CSS-3D layers that mirror the scene camera
// (the same math as drei's <Html transform>) and position them every frame.
// (drei's <Html> renders into separate React roots, which race under
// StrictMode and can leave a card empty; portals avoid that.)
//
// Occlusion ("blending"): the card layer sits *behind* the transparent
// canvas. Each card has an invisible plane in the scene, exactly its size,
// that writes transparent pixels + depth, punching a window through the
// canvas. Anything in the scene in front of the card (planets, rings,
// asteroids) is drawn over that window; anything behind fails the depth test.
// The hint lives in a layer above the canvas (nothing needs to cover it).

const PX = DISTANCE_FACTOR / 400; // world units per CSS px
// Cards fade in only at the far edge of sight (no pop-in): the next card
// stays hidden while you dwell at the current one, then fades in.
const FADE_FAR = [96, 80];
const REVEAL_DIST = 88; // content entrance plays as the card turns solid

const eps = (v) => (Math.abs(v) < 1e-10 ? 0 : v);
function cssMatrix(m, mult) {
  let s = "matrix3d(";
  for (let i = 0; i < 16; i++) s += eps(mult[i] * m.elements[i]) + (i !== 15 ? "," : ")");
  return s;
}
const CAM_MULT = [1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1];
// drei's object matrix multipliers: scale by PX (CSS px → world), flip Y.
const OBJ_MULT = [PX, PX, PX, 1, -PX, -PX, -PX, -1, PX, PX, PX, 1, 1, 1, 1, 1];

const holeMaterial = new THREE.ShaderMaterial({
  vertexShader: "void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: "void main(){ gl_FragColor = vec4(0.0); }",
  side: THREE.DoubleSide,
  blending: THREE.NoBlending,
});
const planeGeo = new THREE.PlaneGeometry(1, 1);

function makeLayer(z) {
  const el = document.createElement("div");
  el.style.cssText = `position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:${z};`;
  const cam = document.createElement("div");
  cam.style.cssText = "position:absolute;top:0;left:0;transform-style:preserve-3d;pointer-events:none;";
  el.appendChild(cam);
  return { el, cam };
}

const _toCard = new THREE.Vector3();
const _fwd = new THREE.Vector3();

export default function CardsInSpace() {
  const size = useThree((s) => s.size);
  const getThree = useThree((s) => s.get);
  const aspect = size.width / Math.max(1, size.height);
  const layout = useMemo(() => computeCardLayout(aspect), [aspect]);
  const hint = useMemo(() => computeHintPose(aspect), [aspect]);
  const layers = useMemo(() => ({ back: makeLayer(0), front: makeLayer(2) }), []);
  const groups = useRef({});
  const state = useRef(null);
  if (state.current == null) {
    state.current = Object.fromEntries(
      [...stations.map((s) => s.id), "hint"].map((id) => [
        id,
        { hidden: null, opacity: -1, revealed: false, locked: null, solid: null, anim: null, pops: [], popsCount: -1 },
      ])
    );
  }

  useLayoutEffect(() => {
    Object.assign(cardWorld, layout);
  }, [layout]);

  // Mount the CSS-3D layers next to the canvas: cards behind, hint in front.
  useEffect(() => {
    const canvas = getThree().gl.domElement;
    const parent = canvas.parentNode;
    canvas.style.position = "relative";
    canvas.style.zIndex = "1";
    canvas.style.pointerEvents = "none";
    parent.insertBefore(layers.back.el, canvas);
    parent.appendChild(layers.front.el);
    for (const s of stations) layers.back.cam.appendChild(hosts[s.id]);
    layers.front.cam.appendChild(hosts.hint);
    const st = state.current;
    return () => {
      layers.back.el.remove();
      layers.front.el.remove();
      Object.values(st).forEach((s) => s.anim?.cancel());
    };
  }, [getThree, layers]);

  useFrame(({ camera, size: sz }) => {
    // Shared camera transform for both layers.
    const w = sz.width;
    const h = sz.height;
    const fov = camera.projectionMatrix.elements[5] * (h / 2);
    camera.updateMatrixWorld();
    const camT = `translateZ(${fov}px)${cssMatrix(camera.matrixWorldInverse, CAM_MULT)}translate(${w / 2}px,${h / 2}px)`;
    for (const L of [layers.back, layers.front]) {
      L.el.style.perspective = `${fov}px`;
      L.cam.style.width = `${w}px`;
      L.cam.style.height = `${h}px`;
      L.cam.style.transform = camT;
    }
    camera.getWorldDirection(_fwd);
    const introGate = ramp(journey.intro ?? 1, 0.8, 1);

    for (const s of stations) {
      const group = groups.current[s.id];
      const host = hosts[s.id];
      const item = layout[s.id];
      const st = state.current[s.id];
      if (!group || !host || !item) continue;

      _toCard.copy(item.position).sub(camera.position);
      const dist = _toCard.length();
      const ahead = _toCard.dot(_fwd) > -item.width * 0.6;
      const opacity = introGate * ramp(dist, FADE_FAR[0], FADE_FAR[1]);
      const hidden = opacity < 0.01 || !ahead;
      if (hidden !== st.hidden) {
        st.hidden = hidden;
        host.style.visibility = hidden ? "hidden" : "visible";
      }
      // The see-through window (occluder) only while the card is solid, so a
      // hidden or still-fading card never cuts a hard edge into the scene.
      const solid = !hidden && opacity > 0.97;
      if (solid !== st.solid) {
        st.solid = solid;
        group.visible = solid;
      }
      if (hidden) continue;
      if (Math.abs(opacity - st.opacity) > 0.005) {
        st.opacity = opacity;
        host.style.opacity = opacity > 0.995 ? "" : opacity.toFixed(3);
      }
      group.updateWorldMatrix(true, false);
      host.style.transform = `translate(-50%,-50%)${cssMatrix(group.matrixWorld, OBJ_MULT)}`;

      const locked = journey.lock.id === s.id && journey.lock.amount > 0.05;
      if (locked !== st.locked) {
        st.locked = locked;
        if (locked) host.setAttribute("data-locked", "");
        else host.removeAttribute("data-locked");
      }

      // One-time content entrance; content waits invisible until then.
      const count = host.getElementsByTagName("*").length;
      if (count !== st.popsCount) {
        st.popsCount = count;
        st.pops = [...host.querySelectorAll("[data-pop]")];
        if (!st.revealed) st.pops.forEach((el) => (el.style.opacity = "0"));
      }
      if (!st.revealed && dist < REVEAL_DIST && introGate > 0.9 && st.pops.length) {
        st.revealed = true;
        st.anim = animate(st.pops, {
          opacity: { from: 0, to: 1 },
          y: { from: 18, to: 0 },
          duration: 900,
          delay: stagger(45, { start: 150 }),
          ease: "outQuint",
        });
      }
    }

    // Lock hint: fades in after the hero, out before the first card.
    const hg = groups.current.hint;
    const hh = hosts.hint;
    const hs = state.current.hint;
    if (hg && hh) {
      const p = journey.value;
      const opacity =
        ramp(p, HINT.show[0], HINT.show[1]) * (1 - ramp(p, HINT.hide[0], HINT.hide[1])) * ramp(journey.intro ?? 1, 0.9, 1);
      const hidden = opacity < 0.01;
      if (hidden !== hs.hidden) {
        hs.hidden = hidden;
        hh.style.visibility = hidden ? "hidden" : "visible";
      }
      if (!hidden) {
        if (Math.abs(opacity - hs.opacity) > 0.005) {
          hs.opacity = opacity;
          hh.style.opacity = opacity.toFixed(3);
        }
        hg.updateWorldMatrix(true, false);
        hh.style.transform = `translate(-50%,-50%)${cssMatrix(hg.matrixWorld, OBJ_MULT)}`;
      }
    }
  });

  return (
    <>
      {stations.map((s) => {
        const item = layout[s.id];
        const design = item.mode === "tall" ? DESIGN.tall : DESIGN.wide;
        return (
          <group
            key={s.id}
            ref={(g) => {
              groups.current[s.id] = g;
            }}
            position={item.position}
            quaternion={item.quaternion}
            scale={item.scale}
          >
            <mesh
              geometry={planeGeo}
              material={holeMaterial}
              scale={[design.w * PX, design.h * PX, 1]}
            />
          </group>
        );
      })}
      <group
        ref={(g) => {
          groups.current.hint = g;
        }}
        position={hint.position}
        quaternion={hint.quaternion}
        scale={hint.scale}
      />
    </>
  );
}
