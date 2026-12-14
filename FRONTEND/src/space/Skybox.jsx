import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { LOW_POWER } from "./journey";
import { skyboxSettled } from "./loading";
import Starfield from "./Starfield";
import Nebula from "./Nebula";

// The static star background: a 360° panorama rendered in Blender
// (equirectangular, see docs/how-to/render-blender-space-assets.md). It
// turns with the camera but never gets closer, like real distant stars.
//
// Why a second canvas: the HTML cards sit *behind* the main (transparent)
// canvas and show through holes the scene cuts for them (see CardsInSpace).
// An opaque background drawn on the main canvas would hide a card while it
// fades in. So the sky gets its own canvas at the very back:
//   sky canvas  →  card layer  →  main canvas (planets, asteroids…)
// It renders with the main camera every frame, so the two always agree.
//
// Mount it inside the background group: it copies that group's rotation,
// which is how the cursor drift while locked onto a card turns space.
//
// If the image can't load (e.g. not rendered yet), it falls back to the
// procedural Starfield + Nebula.

// Phones/tablets get 4k: many mobile GPUs can't hold a texture wider than 4096.
const SKYBOX_URL = `/space/skybox_${LOW_POWER ? "4k" : "6k"}.webp`;

const _q = new THREE.Quaternion();
const _size = new THREE.Vector2();

export default function Skybox() {
  const mainCanvas = useThree((s) => s.gl.domElement);
  const anchorRef = useRef(null);
  const [sky, setSky] = useState(null);
  const [hasFailed, setHasFailed] = useState(false);

  // Load the image, then build the sky canvas around it.
  useEffect(() => {
    const controller = new AbortController();
    new THREE.TextureLoader().load(
      SKYBOX_URL,
      (texture) => {
        if (controller.signal.aborted) {
          texture.dispose();
          return;
        }
        texture.mapping = THREE.EquirectangularReflectionMapping;
        texture.colorSpace = THREE.SRGBColorSpace;
        // On screen the panorama is shown at about 1:1, never shrunk much,
        // so mipmaps (smaller copies for far-away surfaces) would only cost
        // an extra third of GPU memory.
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;

        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;";
        // First child of the canvas wrapper = behind the card layer.
        mainCanvas.parentNode.insertBefore(canvas, mainCanvas.parentNode.firstChild);

        const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
        const scene = new THREE.Scene();
        scene.background = texture;
        setSky({ canvas, renderer, scene, texture });
        skyboxSettled.resolve();
      },
      undefined,
      () => {
        if (controller.signal.aborted) return;
        setHasFailed(true);
        skyboxSettled.resolve();
      },
    );
    return () => controller.abort();
  }, [mainCanvas]);

  // Tear the sky canvas down with the component.
  useEffect(() => {
    if (!sky) return undefined;
    return () => {
      sky.renderer.dispose();
      sky.texture.dispose();
      sky.canvas.remove();
    };
  }, [sky]);

  useFrame((state) => {
    if (!sky || !anchorRef.current) return;
    const { width, height } = state.size;
    const dpr = state.gl.getPixelRatio();
    if (sky.renderer.getPixelRatio() !== dpr) sky.renderer.setPixelRatio(dpr);
    const current = sky.renderer.getSize(_size);
    if (current.x !== width || current.y !== height) sky.renderer.setSize(width, height, false);

    sky.scene.backgroundRotation.setFromQuaternion(anchorRef.current.getWorldQuaternion(_q));
    sky.renderer.render(sky.scene, state.camera);
  });

  return (
    <group ref={anchorRef}>
      {hasFailed && (
        <>
          <Nebula />
          <Starfield />
        </>
      )}
    </group>
  );
}
