import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { shadersCompiled, skyboxSettled } from "./loading";

// Compiles every shader in the scene up front, while the intro hides it.
//
// three.js compiles an object's shader the first time it draws it, which
// can stall a frame for 50-300 ms. Objects that start hidden (planets in
// the distance haze, cards not yet in view) would each stall mid-scroll, the
// moment they appear. renderer.compileAsync() compiles a scene's shaders
// without drawing, but only for *visible* objects, so this briefly marks
// everything visible, starts the compile (which collects its list
// immediately), then puts visibility back before the next frame.
//
// Mount it last inside <Canvas> so every other object already exists.
export default function Prewarm() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const controller = new AbortController();
    // Wait for the background: if the skybox failed, the fallback stars
    // mount instead, and their shaders should be in this compile too.
    skyboxSettled.promise.then(() => {
      if (controller.signal.aborted) return;
      const hidden = [];
      scene.traverse((o) => {
        if (o.visible) return;
        hidden.push(o);
        o.visible = true;
      });
      const compiling = gl.compileAsync(scene, camera);
      for (const o of hidden) o.visible = false;
      // A compile error shouldn't block the intro forever; the shader just
      // compiles on first draw instead, as it did before.
      compiling.catch(() => {}).finally(() => shadersCompiled.resolve());
    });
    return () => controller.abort();
  }, [gl, scene, camera]);

  return null;
}
