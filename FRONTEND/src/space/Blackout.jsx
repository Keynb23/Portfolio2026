import { useEffect, useRef } from "react";
import gsap from "gsap";
import { journey, ramp, BLACKOUT } from "./journey";

// Full-screen black over the scene from partway into the outro on. It sits
// under the outro video (z-35), which is opaque by then, so normally it's
// never seen; if the video can't play, this fade is the whole outro. Above
// the cards and canvas, below the contact section (z-40) and nav (z-50).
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
