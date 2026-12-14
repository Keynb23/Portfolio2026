import { useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { INTRO_STAR, LOW_POWER, stations } from "./journey";
import CameraRig from "./CameraRig";
import Skybox from "./Skybox";
import Planet from "./Planet";
import IntroStar from "./IntroStar";
import Asteroids from "./Asteroids";
import CardsInSpace from "./CardsInSpace";
import Prewarm from "./Prewarm";

// Full-screen fixed 3D backdrop: the flight through toon space.
// Loaded lazily (SpaceApp): three.js downloads while the intro video plays.
//
// The content cards live inside the scene as CSS-3D HTML (see CardsInSpace,
// "blending" occlusion): the HTML sits *behind* a transparent canvas and the
// scene punches a see-through hole where each card is, so planets, rings and
// asteroids in front of a card are drawn over it. That's why the canvas has
// alpha and no background color: the star background is its own canvas at
// the very back (see Skybox).
// The canvas never takes pointer events; the cards themselves do.
//
// isPaused stops the render loop (nothing draws) while the intro video
// covers the screen, so the GPU's time goes to decoding the video. Loading
// and shader compiling (Prewarm) still happen while paused.
export default function SpaceCanvas({ isPaused }) {
  const backgroundRef = useRef(null);
  return (
    <div data-space-canvas className="pointer-events-none fixed inset-0 z-0">
      <Canvas
        flat
        frameloop={isPaused ? "never" : "always"}
        dpr={[1, LOW_POWER ? 1.25 : 1.75]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        camera={{ fov: 60, near: 0.1, far: 1500, position: [0, 0, 0] }}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
          gl.domElement.style.pointerEvents = "none";
          gl.domElement.setAttribute("aria-hidden", "true");
        }}
      >
        {/* INTRO_STAR is the sun: lights for any standard/toon materials. */}
        <ambientLight intensity={0.35} />
        <pointLight position={INTRO_STAR.position} color={INTRO_STAR.color} intensity={2.6} decay={0} />
        <CameraRig backgroundRef={backgroundRef} />
        {/* Everything behind the cards. While locked onto a card the cursor
            drifts this group instead of the camera. */}
        <group ref={backgroundRef}>
          <Skybox />
          <IntroStar />
          {stations.map((s) => (
            <Planet key={s.id} station={s} />
          ))}
          <Asteroids />
        </group>
        <CardsInSpace />
        <Prewarm />
      </Canvas>
    </div>
  );
}
