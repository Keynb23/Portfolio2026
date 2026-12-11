import { useEffect, useRef } from "react";
import gsap from "gsap";
import { Crosshair } from "lucide-react";
import { journey, stations, unlockCard } from "./journey";

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", " ", "Spacebar", "Home", "End", "Escape"]);
// CardsInSpace dispatches this on window whenever a card is clicked to lock.
const LOCK_EVENT = "space:lock";

// "Just scroll to unlock": while locked onto a card, the first wheel /
// touch-drag / scroll key releases the lock and is swallowed so the page
// doesn't jump. The rest of that same gesture (trackpad inertia) is
// swallowed too; after that scrolling works normally again.
// Also shows a small "Locked on" pill while a card is locked.
export default function LockControls() {
  const pillRef = useRef(null);
  const labelRef = useRef(null);

  useEffect(() => {
    let armed = false; // a lock is engaged and hasn't been released yet
    let releasedAt = -1e9;
    let lastSwallow = -1e9;

    const onLock = () => {
      armed = true;
    };
    const intercept = (e) => {
      if (document.querySelector("dialog[open]")) return; // résumé dialog scrolls itself
      const now = performance.now();
      if (armed && journey.lock.id) {
        if (e.cancelable) e.preventDefault();
        armed = false;
        unlockCard(gsap);
        releasedAt = now;
        lastSwallow = now;
        return;
      }
      // Rest of the releasing gesture: keep swallowing while events keep
      // streaming in (gaps < 180ms), for at most ~1.2s.
      if (now - lastSwallow < 180 && now - releasedAt < 1200) {
        if (e.cancelable) e.preventDefault();
        lastSwallow = now;
      }
    };
    const onKey = (e) => {
      if (!armed || !SCROLL_KEYS.has(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
      // Typing in a field (or Space on a button/link) isn't a scroll.
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === " " && (tag === "BUTTON" || tag === "A")) return;
      intercept(e);
    };

    const opts = { passive: false, capture: true };
    window.addEventListener(LOCK_EVENT, onLock);
    window.addEventListener("wheel", intercept, opts);
    window.addEventListener("touchmove", intercept, opts);
    window.addEventListener("keydown", onKey, true);

    let shown = false;
    const tick = () => {
      const id = journey.lock.id;
      if (!id) armed = false; // unlocked elsewhere (e.g. nav link)
      const want = armed && !!id;
      if (want && labelRef.current) {
        const label = stations.find((s) => s.id === id)?.label ?? "";
        if (labelRef.current.textContent !== label) labelRef.current.textContent = label;
      }
      if (want !== shown && pillRef.current) {
        shown = want;
        pillRef.current.dataset.shown = want ? "true" : "false";
      }
    };
    gsap.ticker.add(tick);

    return () => {
      window.removeEventListener(LOCK_EVENT, onLock);
      window.removeEventListener("wheel", intercept, opts);
      window.removeEventListener("touchmove", intercept, opts);
      window.removeEventListener("keydown", onKey, true);
      gsap.ticker.remove(tick);
    };
  }, []);

  return (
    <div
      ref={pillRef}
      data-shown="false"
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex translate-y-3 justify-center opacity-0 transition duration-500 data-[shown=true]:translate-y-0 data-[shown=true]:opacity-100"
    >
      <p className="inline-flex items-center gap-2 rounded-full border-2 border-sage/50 bg-ink/80 px-4 py-1.5 text-xs font-medium tracking-wide text-neutral-300 shadow-[3px_3px_0_0_var(--color-forest)]">
        <Crosshair size={14} aria-hidden="true" className="text-sage" />
        <span>
          Locked on <span ref={labelRef} className="text-white" />
        </span>
        <span aria-hidden="true" className="text-neutral-600">
          ·
        </span>
        <span>scroll to unlock</span>
      </p>
    </div>
  );
}
