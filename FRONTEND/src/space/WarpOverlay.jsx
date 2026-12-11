import { useEffect, useRef } from "react";
import gsap from "gsap";
import { journey, ramp, STRETCH, BLACKOUT, LOW_POWER } from "./journey";
import { stretchAmount } from "./scene/shared";

// DOM side of the black hole: fixed above the cards (z-10) and canvas (z-0),
// below the contact finale (z-40) and nav (z-50).
//
// Every tick it writes, on document.documentElement:
//   --warp      0 → 1 over STRETCH (stretchAmount: long ease-in, the first
//               third is barely perceptible, it builds toward the end)
//   --blackout  0 → 1 over BLACKOUT
//
// It also stretches the whole [data-space-canvas] wrapper (canvas AND any
// HTML cards rendered inside it) VERTICALLY only, from the screen center.
// Width never changes, so no side bars. Layers inside the wrapper should
// NOT apply their own --warp scale, or they would be stretched twice.
//
// All writes are direct style mutations; no React state per frame.

const WRAPPER_SELECTOR = "[data-space-canvas]";
const MAX_STRETCH_Y = 1.1; // extra vertical scale at the end of STRETCH

export default function WarpOverlay() {
  const rootRef = useRef(null);
  const vignetteRef = useRef(null);
  const raysRef = useRef(null);
  const blackRef = useRef(null);

  useEffect(() => {
    const html = document.documentElement;
    let wrapper = null;
    let lastW = -1;
    let lastB = -1;
    let rayAngle = 0;

    const tick = (_t, deltaMs) => {
      const v = journey.value;
      const w = stretchAmount(v, STRETCH);
      const b = ramp(v, BLACKOUT.start, BLACKOUT.end);

      // Slow swirl of the streak rays even when the value is steady.
      if (w > 0.001 && raysRef.current) {
        rayAngle = (rayAngle + (deltaMs / 1000) * (3 + 14 * w)) % 360;
        raysRef.current.style.transform = `rotate(${rayAngle.toFixed(2)}deg) scale(${(1 + w * 0.4).toFixed(4)})`;
      }

      const wChanged = Math.abs(w - lastW) > 1e-4;
      const bChanged = Math.abs(b - lastB) > 1e-4;
      if (!wChanged && !bChanged) return;

      const root = rootRef.current;
      if (root) root.style.visibility = w > 0.001 || b > 0.001 ? "visible" : "hidden";

      if (wChanged) {
        lastW = w;
        html.style.setProperty("--warp", w.toFixed(4));

        if (vignetteRef.current) {
          // The clear center shrinks from ~75% to ~5% of the screen.
          const inner = 75 - 70 * w;
          const outer = inner + 25 + 20 * (1 - w);
          vignetteRef.current.style.background = `radial-gradient(ellipse at center, transparent ${inner.toFixed(
            1,
          )}%, rgba(0,0,0,${(0.55 + 0.45 * w).toFixed(3)}) ${outer.toFixed(1)}%)`;
          vignetteRef.current.style.opacity = Math.min(1, w * 2).toFixed(3);
        }
        if (raysRef.current) raysRef.current.style.opacity = (w * (LOW_POWER ? 0.22 : 0.32)).toFixed(3);

        if (!wrapper || !wrapper.isConnected) wrapper = document.querySelector(WRAPPER_SELECTOR);
        if (wrapper) {
          if (w > 0.0005) {
            wrapper.style.transformOrigin = "50% 50%";
            wrapper.style.transform = `scale(1, ${(1 + w * MAX_STRETCH_Y).toFixed(4)})`;
          } else {
            wrapper.style.transform = "";
            wrapper.style.filter = "";
          }
        }
      }

      if (bChanged) {
        lastB = b;
        html.style.setProperty("--blackout", b.toFixed(4));
        if (blackRef.current) blackRef.current.style.opacity = b.toFixed(4);
      }
    };

    tick(0, 16);
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      html.style.removeProperty("--warp");
      html.style.removeProperty("--blackout");
      if (wrapper) {
        wrapper.style.transform = "";
        wrapper.style.filter = "";
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden"
      style={{ visibility: "hidden" }}
    >
      {/* Toon streak rays radiating from the vanishing point. */}
      <div
        ref={raysRef}
        className="absolute left-1/2 top-1/2 h-[200vmax] w-[200vmax] -translate-x-1/2 -translate-y-1/2"
        style={{ opacity: 0, mixBlendMode: "screen" }}
      >
        <div
          className="h-full w-full"
          style={{
            background:
              "repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.0) 0deg 5deg, rgba(255,255,255,0.55) 5deg 5.4deg, rgba(0,0,0,0) 5.4deg 11deg, rgba(156,191,163,0.6) 11deg 11.3deg, rgba(0,0,0,0) 11.3deg 17deg, rgba(255,122,47,0.5) 17deg 17.25deg, rgba(0,0,0,0) 17.25deg 23deg)",
            // Hollow center: rays only show toward the edges, like motion lines in a comic panel.
            maskImage: "radial-gradient(circle at center, transparent 8%, black 30%)",
            WebkitMaskImage: "radial-gradient(circle at center, transparent 8%, black 30%)",
          }}
        />
      </div>

      {/* Vignette closing in. */}
      <div ref={vignetteRef} className="absolute inset-0" style={{ opacity: 0 }} />

      {/* Point of no return: full black. */}
      <div ref={blackRef} className="absolute inset-0 bg-black" style={{ opacity: 0 }} />
    </div>
  );
}
