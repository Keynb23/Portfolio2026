import { useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { INTRO_STAR, LOW_POWER, stations } from "./journey";
import CameraRig from "./CameraRig";
import Starfield from "./Starfield";
import Nebula from "./Nebula";
import Planet from "./Planet";
import IntroStar from "./IntroStar";
import Asteroids from "./Asteroids";
import CardsInSpace from "./CardsInSpace";

// Full-screen fixed 3D backdrop: the flight through toon space.
// Extra scene elements (e.g. the black-hole effect) are passed as children.
//
// The content cards live inside the scene as CSS-3D HTML (see CardsInSpace,
// "blending" occlusion): the HTML sits *behind* a transparent canvas and the
// scene punches a see-through hole where each card is, so planets, rings and
// asteroids in front of a card are drawn over it. That's why the canvas has
// alpha and no background color: the ink backdrop is the page's CSS.
// The canvas never takes pointer events; the cards themselves do.
export default function SpaceCanvas({ children }) {
  const backgroundRef = useRef(null);
  return (
    <div data-space-canvas className="pointer-events-none fixed inset-0 z-0">
      <Canvas
        flat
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
          <Nebula />
          <Starfield />
          <IntroStar />
          {stations.map((s) => (
            <Planet key={s.id} station={s} />
          ))}
          <Asteroids />
        </group>
        <CardsInSpace />
        {children}
      </Canvas>
    </div>
  );
}
