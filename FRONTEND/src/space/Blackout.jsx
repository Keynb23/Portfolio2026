import { useEffect, useRef } from "react";
import gsap from "gsap";
import { journey, ramp, BLACKOUT } from "./journey";

// Full-screen black over the scene for everything past the outro point.
// The outro video ends on black and hands off to this; scrolling back up
// from contact fades from it back into space. Above the cards and canvas,
// below the contact section (z-40) and nav (z-50).
export default function Blackout() {
  const ref = useRef(null);

  useEffect(() => {
    let last = -1;
    const tick = () => {
      const el = ref.current;
      const b = ramp(journey.value, BLACKOUT.start, BLACKOUT.end);
      if (!el || Math.abs(b - last) < 1e-4) return;
      last = b;
      el.style.opacity = b.toFixed(4);
      el.style.visibility = b > 0.001 ? "visible" : "hidden";
    };
    tick();
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 bg-black"
      style={{ opacity: 0, visibility: "hidden" }}
    />
  );
}
