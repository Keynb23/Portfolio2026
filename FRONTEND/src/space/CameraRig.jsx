import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { journey, cameraPositionAt, ramp, outroPose } from "./journey";
import { STAR_POS } from "./scene/shared";
import { BASE_FOV, cardWorld, lockPose } from "./cardLayout";
import { outroFov } from "./videoSize";

const UP = new THREE.Vector3(0, 1, 0);
const IDENTITY = new THREE.Quaternion();
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Background drift while locked onto a card (radians at the screen edge).
const DRIFT_YAW = 0.07;
const DRIFT_PITCH = 0.045;

// Flies the camera along the journey path. Only touches position and
// quaternion, plus the FOV during the outro (60° the rest of the time).
//
// Lock-on: journey.lock.amount blends from the path pose to a pose squarely
// in front of the locked card. While locked the camera is perfectly still
// and the cursor instead turns the background group (`backgroundRef`)
// around the camera, so space drifts behind the steady card.
export default function CameraRig({ backgroundRef }) {
  const pointer = useRef({ x: 0, y: 0 });
  const tmp = useRef(null);
  if (tmp.current == null) {
    tmp.current = {
      pos: new THREE.Vector3(),
      look: new THREE.Vector3(),
      side: new THREE.Vector3(),
      offset: new THREE.Vector3(),
      smooth: new THREE.Vector2(),
      drift: new THREE.Vector2(),
      m: new THREE.Matrix4(),
      qStar: new THREE.Quaternion(),
      qPath: new THREE.Quaternion(),
      lockPos: new THREE.Vector3(),
      lockQ: new THREE.Quaternion(),
      bgQ: new THREE.Quaternion(),
      euler: new THREE.Euler(),
      pivot: new THREE.Vector3(),
      bank: 0,
    };
  }

  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return undefined;
    const onMove = (e) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  useFrame((state, delta) => {
    const t = tmp.current;
    const cam = state.camera;
    const dt = Math.min(delta, 0.1);
    const time = state.clock.elapsedTime;
    const v = journey.value;
    const intro = journey.intro ?? 1;
    const lock = journey.lock;
    const card = lock.id ? cardWorld[lock.id] : null;
    const a = card ? lock.amount : 0;

    // Cursor steering fades in only once the intro pan is done.
    const steer = ramp(intro, 0.8, 1);
    const k = 1 - Math.exp(-dt * 2.5);
    t.smooth.x += (pointer.current.x * steer - t.smooth.x) * k;
    t.smooth.y += (pointer.current.y * steer - t.smooth.y) * k;

    cameraPositionAt(v, t.pos);
    cameraPositionAt(v + 0.02, t.look);
    cameraPositionAt(v + 0.01, t.side);

    // Parallax + idle float.
    t.offset.set(
      t.smooth.x * 2.5 + Math.sin(time * 0.31) * 0.35,
      t.smooth.y * 1.5 + Math.sin(time * 0.47) * 0.3,
      0
    );
    cam.position.copy(t.pos).add(t.offset);
    t.look.addScaledVector(t.offset, 0.4);

    // Normal path orientation, with a gentle bank into the weave.
    t.m.lookAt(cam.position, t.look, UP);
    t.qPath.setFromRotationMatrix(t.m);
    const targetBank = -(t.side.x - t.pos.x) * 0.12 - t.smooth.x * 0.03;
    t.bank += (targetBank - t.bank) * k;
    cam.quaternion.copy(t.qPath);
    cam.rotateZ(t.bank);
    t.qPath.copy(cam.quaternion);

    if (intro < 1) {
      t.m.lookAt(cam.position, STAR_POS, UP);
      t.qStar.setFromRotationMatrix(t.m);
      cam.quaternion.slerpQuaternions(t.qStar, t.qPath, easeInOut(Math.max(0, intro)));
    }

    // Lock-on blend: path pose → steady pose facing the card.
    if (a > 0) {
      lockPose(card, cam.fov, state.size.width / state.size.height, t.lockPos, t.lockQ);
      cam.position.lerp(t.lockPos, a);
      cam.quaternion.slerp(t.lockQ, a);
    }

    // Outro: ease into the exact pose the Blender outro's first frame was
    // rendered from: facing straight down -Z with +Y up, which is the
    // identity rotation. The sky only depends on rotation, so position
    // doesn't need to match.
    const outro = outroPose(v);
    if (outro > 0) cam.quaternion.slerp(IDENTITY, easeInOut(outro));
    // ...and the same field of view as the video as shown on this screen
    // (see outroFov: a cropped video shows less than its rendered 60°).
    const fov =
      outro > 0 ? BASE_FOV + (outroFov(state.size.width, state.size.height) - BASE_FOV) * easeInOut(outro) : BASE_FOV;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }

    // Background drift: the cursor turns space around the camera, scaled by
    // the lock amount (so it's zero during normal flight) and gone by the
    // time the outro pose is reached.
    const bg = backgroundRef?.current;
    if (bg) {
      const kd = 1 - Math.exp(-dt * 1.6); // slower, floatier than the camera
      const da = a * (1 - outro);
      t.drift.x += (t.smooth.x * da - t.drift.x) * kd;
      t.drift.y += (t.smooth.y * da - t.drift.y) * kd;
      if (outro > 0.99) t.drift.set(0, 0);
      if (Math.abs(t.drift.x) + Math.abs(t.drift.y) < 1e-5) {
        bg.position.set(0, 0, 0);
        bg.quaternion.identity();
      } else {
        // Rotate around the camera position: R about pivot c = translate(c - R·c) · R.
        t.euler.set(t.drift.y * DRIFT_PITCH, -t.drift.x * DRIFT_YAW, 0, "YXZ");
        t.bgQ.setFromEuler(t.euler);
        // Express the turn in the camera's own frame so it reads as "space
        // sliding sideways/up" regardless of where the camera faces.
        t.bgQ.premultiply(cam.quaternion).multiply(t.lockQ.copy(cam.quaternion).invert());
        t.pivot.copy(cam.position).applyQuaternion(t.bgQ);
        bg.position.copy(cam.position).sub(t.pivot);
        bg.quaternion.copy(t.bgQ);
      }
    }
  });

  return null;
}
