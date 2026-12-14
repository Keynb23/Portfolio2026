import { useEffect, useState } from "react";
import gsap from "gsap";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { journey, CONTACT } from "./journey";
import { stops, flyTo } from "./flight";

// Next / Previous: step through the stops (hero → each card → contact)
// without scrolling. Hidden until scrolling unlocks after the intro.
// Previous is gone at the hero, Next is gone at contact.

// "Where am I" is journey.target (the scroll position). Anything within
// NEAR of a stop counts as being at it; this must be wider than a card's
// dwell (±0.008 progress), or sitting on a card would count as just past it.
const NEAR = 0.01;

function neighbors(p) {
  const prev = stops.findLast((s) => s.at < p - NEAR) ?? null;
  // Once contact is showing, there's nowhere further to go.
  const next = p >= CONTACT.start ? null : (stops.find((s) => s.at > p + NEAR) ?? null);
  return { prev, next };
}

const buttonStyles =
  "inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-2 border-white/20 bg-ink/70 px-3 py-2 text-sm font-medium text-white backdrop-blur transition-colors duration-200 hover:border-sage hover:text-sage";

export default function StepButtons() {
  const [state, setState] = useState({ isLocked: true, prev: null, next: null });

  useEffect(() => {
    const html = document.documentElement;
    let last = "";
    // Re-render only when something visible changes, not every frame.
    const tick = () => {
      const isLocked = html.classList.contains("scroll-locked");
      const { prev, next } = neighbors(journey.target);
      const key = `${isLocked}|${prev?.hash}|${next?.hash}`;
      if (key === last) return;
      last = key;
      setState({ isLocked, prev, next });
    };
    tick();
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, []);

  const { isLocked, prev, next } = state;
  if (isLocked) return null;
  return (
    <nav aria-label="Step through sections" className="fixed right-4 bottom-20 z-50 flex gap-2 sm:right-6 sm:bottom-6">
      {prev && (
        <button type="button" onClick={() => flyTo(prev.hash)} aria-label={`Previous: ${prev.label}`} className={buttonStyles}>
          <ChevronLeft size={18} aria-hidden="true" className="shrink-0" />
          <span className="hidden sm:inline">{prev.label}</span>
        </button>
      )}
      {next && (
        <button type="button" onClick={() => flyTo(next.hash)} aria-label={`Next: ${next.label}`} className={buttonStyles}>
          <span className="hidden sm:inline">{next.label}</span>
          <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
        </button>
      )}
    </nav>
  );
}
