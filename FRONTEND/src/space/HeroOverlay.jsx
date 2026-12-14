import { Fragment, useEffect, useRef } from "react";
import gsap from "gsap";
import { animate, stagger } from "animejs";
import { ChevronDown, ChevronRight } from "lucide-react";
import { profile } from "../content";
import Magnetic from "../animation/Magnetic";
import { prefersReducedMotion } from "../animation/motion";
import { journey, stations, ramp, scrollYFor, LOW_POWER, LAUNCH_DELAY_MS } from "./journey";

const FLY_END = 0.06; // hero has flown past by this much progress
const INTRO_SHOW = 0.75; // appear once the opening pan is this far along

function flyTo(id) {
  const station = stations.find((s) => s.id === id);
  if (!station) return;
  window.scrollTo({ top: scrollYFor(station.at), behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

// The title card floating in open space at the start of the journey.
// Waits for the intro pan, plays its entrance once, then scales up past
// the camera (with blur) as you start scrolling.
export default function HeroOverlay({ onOpenResume }) {
  const rootRef = useRef(null);
  const innerRef = useRef(null);
  const hintRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    const inner = innerRef.current;
    const hint = hintRef.current;
    if (!root || !inner || !hint) return;
    const reduced = prefersReducedMotion();
    const useBlur = !LOW_POWER && !reduced;
    const letters = [...root.querySelectorAll(".hero-letter")];
    const lines = [...root.querySelectorAll("[data-hero-line]")];
    // "Scroll to launch" waits until scrolling actually unlocks (SpaceApp
    // unlocks at the same moment): hidden, not just transparent, so it
    // can't be clicked early either.
    const launch = root.querySelector("[data-hero-launch]");
    const anims = [];

    if (!reduced) [...letters, ...lines].forEach((el) => (el.style.opacity = "0"));
    launch.style.visibility = "hidden";

    let entered = false;
    let launchShown = false;
    let hidden = null;
    const setHidden = (h) => {
      if (h === hidden) return;
      hidden = h;
      root.style.visibility = h ? "hidden" : "visible";
      root.inert = h;
      if (h) root.setAttribute("aria-hidden", "true");
      else root.removeAttribute("aria-hidden");
    };

    const enter = () => {
      entered = true;
      // The entrance below takes ~1.7s; that moment is when the hero has
      // "landed" (scrolling stays locked until LAUNCH_DELAY_MS after it).
      journey.heroLandedAt = performance.now() + (reduced ? 0 : 1700);
      if (reduced) return;
      anims.push(
        animate(letters, {
          opacity: [0, 1],
          y: { from: 48, to: 0 },
          rotate: { from: () => (Math.random() - 0.5) * 24, to: 0 },
          duration: 900,
          delay: stagger(38, { start: 100 }),
          ease: "outBack(1.6)",
        }),
        animate(lines, {
          opacity: [0, 1],
          y: { from: 22, to: 0 },
          duration: 800,
          delay: stagger(110, { start: 450 }),
          ease: "outQuint",
        }),
      );
    };

    const tick = () => {
      const intro = journey.intro ?? 1;
      if (!entered && intro >= INTRO_SHOW) enter();
      if (entered && !launchShown && performance.now() >= journey.heroLandedAt + LAUNCH_DELAY_MS) {
        launchShown = true;
        launch.style.visibility = "";
        if (!reduced) {
          anims.push(animate(launch, { opacity: [0, 1], y: { from: 14, to: 0 }, duration: 700, ease: "outQuint" }));
        }
      }
      const t = ramp(journey.value, 0, FLY_END);
      if (!entered || t > 0.995) {
        setHidden(true);
        return;
      }
      setHidden(false);
      if (reduced) {
        inner.style.opacity = String(1 - t);
        hint.style.opacity = String(1 - t);
        return;
      }
      // Flying past: grows toward you, lifts slightly, blurs and fades.
      const scale = 1 + t * t * 2.2;
      inner.style.transform = `translate3d(0,${-t * 6}vh,0) scale(${scale})`;
      inner.style.opacity = String(1 - ramp(t, 0.15, 1));
      hint.style.opacity = String(1 - ramp(t, 0, 0.3));
      if (useBlur) inner.style.filter = t > 0.01 ? `blur(${(t * 14).toFixed(2)}px)` : "none";
    };

    tick();
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      anims.forEach((a) => a.cancel());
      launch.style.visibility = "";
      [...letters, ...lines, launch].forEach((el) => {
        el.style.opacity = "";
        el.style.transform = "";
      });
    };
  }, []);

  return (
    <section
      ref={rootRef}
      id="top"
      aria-labelledby="hero-title"
      className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center px-5 pt-12"
      style={{ visibility: "hidden" }}
      aria-hidden="true"
      inert
    >
      <div ref={innerRef} className="pointer-events-auto relative max-w-5xl text-center will-change-transform">
        <p
          data-hero-line
          className="mb-6 inline-flex items-center gap-2 rounded-full border-2 border-sage/60 bg-ink/50 px-4 py-1.5 text-sm font-medium text-sage md:text-base"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" />
          {profile.title}
        </p>

        <h1
          id="hero-title"
          aria-label={profile.name}
          className="text-[clamp(3.25rem,11vw,8.5rem)] leading-[0.95] font-semibold tracking-[-0.04em] [text-shadow:5px_5px_0_var(--color-forest)]"
        >
          {profile.name.split(" ").map((word, w) => (
            <Fragment key={w}>
              {w > 0 && " "}
              <span aria-hidden="true" className="inline-block whitespace-nowrap">
                {word.split("").map((ch, i) => (
                  <span key={i} className="hero-letter inline-block">
                    {ch}
                  </span>
                ))}
              </span>
            </Fragment>
          ))}
        </h1>

        <p data-hero-line className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-neutral-300 md:text-2xl">
          {profile.summary}
        </p>

        <div data-hero-line className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
          <Magnetic>
            <button
              type="button"
              onClick={onOpenResume}
              className="cursor-pointer rounded-full border-2 border-white bg-white px-7 py-3 text-base font-medium text-ink shadow-[4px_4px_0_0_var(--color-forest)] transition-colors hover:bg-sage"
            >
              Résumé
            </button>
          </Magnetic>
          <button
            type="button"
            onClick={() => flyTo("work")}
            className="group inline-flex cursor-pointer items-center gap-1 text-base font-medium text-sage hover:underline hover:underline-offset-4"
          >
            See my work
            <ChevronRight size={18} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>

      <div ref={hintRef} className="absolute inset-x-0 bottom-8 flex justify-center">
      <button
        type="button"
        data-hero-launch
        onClick={() => flyTo(stations[0]?.id)}
        className="pointer-events-auto flex cursor-pointer flex-col items-center gap-1 text-xs font-semibold tracking-[0.25em] text-neutral-400 uppercase transition-colors hover:text-white"
      >
        Scroll to launch
        <ChevronDown size={18} aria-hidden="true" className="animate-bounce motion-reduce:animate-none" />
      </button>
      </div>
    </section>
  );
}
