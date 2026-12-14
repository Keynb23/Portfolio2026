import { useEffect, useRef } from "react";
import gsap from "gsap";
import { createTimeline, stagger } from "animejs";
import { ArrowUpRight, Youtube } from "lucide-react";
import { profile, show } from "../content";
import Magnetic from "../animation/Magnetic";
import { SpotifyIcon } from "../components/Podcast";
import { journey, ramp, BLACKOUT, CONTACT, LOW_POWER } from "./journey";

// The far side of the black hole: contact on pure black. Fixed above the
// Blackout layer (z-30), below the nav (z-50). Hidden + inert until
// journey.value reaches CONTACT.start, then fades in over CONTACT and plays
// a one-time anime.js entrance. Scrolling back above BLACKOUT.start resets
// the entrance so it plays again next time.

const HEADING = "Let's talk.";

// A handful of slowly drifting sage motes for a quiet afterglow.
const MOTES = Array.from({ length: LOW_POWER ? 6 : 14 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  top: (i * 53 + 23) % 100,
  size: 2 + (i % 3),
  dur: 14 + (i % 5) * 4,
  delay: -(i * 1.7),
}));

const pill =
  "cf-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 px-6 py-3 font-medium opacity-0 transition-colors hover:border-white hover:bg-white hover:text-ink";

export default function ContactFinale({ onOpenResume }) {
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let shown = null;
    let played = false;
    let tl = null;
    let lastOpacity = -1;

    const q = (sel) => root.querySelectorAll(sel);

    const play = () => {
      tl?.revert();
      tl = createTimeline({ defaults: { ease: "outExpo", duration: 900 } })
        .add(q(".cf-ring"), { opacity: [0, 1], scale: [0.2, 1], duration: 1800, ease: "outQuart" }, 0)
        .add(q(".cf-kicker"), { opacity: [0, 1], translateY: [12, 0] }, 150)
        .add(
          q(".cf-letter"),
          {
            opacity: [0, 1],
            translateY: ["0.9em", "0em"],
            rotate: { from: (_el, i) => (i % 2 ? 1 : -1) * (10 + (i % 3) * 6), to: 0 },
            scaleY: [1.8, 1],
            ease: "outBack(1.6)",
            duration: 800,
            delay: stagger(45),
          },
          250,
        )
        .add(q(".cf-line"), { opacity: [0, 1], translateY: [16, 0] }, 700)
        .add(q(".cf-email"), { opacity: [0, 1], scale: [0.92, 1], letterSpacing: ["0.12em", "0em"] }, 850)
        .add(
          q(".cf-pill"),
          {
            opacity: [0, 1],
            translateY: [24, 0],
            scale: [0.8, 1],
            ease: "outBack(1.4)",
            duration: 700,
            delay: stagger(70, { from: "center" }),
          },
          1000,
        )
        .add(q(".cf-foot"), { opacity: [0, 1] }, 1300);
    };

    const reset = () => {
      // revert() clears anime's inline styles, so elements fall back to
      // their opacity-0 classes, ready to play again.
      tl?.revert();
      tl = null;
    };

    const tick = () => {
      const v = journey.value;
      const visible = v >= CONTACT.start;

      if (visible !== shown) {
        shown = visible;
        root.style.visibility = visible ? "visible" : "hidden";
        root.style.pointerEvents = visible ? "auto" : "none";
        root.inert = !visible;
        root.setAttribute("aria-hidden", visible ? "false" : "true");
      }

      if (visible) {
        const o = ramp(v, CONTACT.start, CONTACT.end);
        if (Math.abs(o - lastOpacity) > 1e-4) {
          lastOpacity = o;
          root.style.opacity = o.toFixed(4);
        }
        if (!played) {
          played = true;
          play();
        }
      } else if (v < BLACKOUT.start && played) {
        played = false;
        reset();
      }
    };

    tick();
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      tl?.revert();
    };
  }, []);

  return (
    <section
      id="contact"
      ref={rootRef}
      aria-hidden="true"
      inert
      className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-black text-white"
      style={{ visibility: "hidden", opacity: 0, pointerEvents: "none" }}
    >
      <style>{`
        @keyframes cf-drift {
          0%   { transform: translate3d(0, 0, 0); opacity: 0; }
          15%  { opacity: 0.7; }
          50%  { transform: translate3d(14px, -40px, 0); }
          85%  { opacity: 0.5; }
          100% { transform: translate3d(-10px, -80px, 0); opacity: 0; }
        }
        @keyframes cf-breathe {
          0%, 100% { transform: scale(1); opacity: 0.55; }
          50%      { transform: scale(1.04); opacity: 0.85; }
        }
      `}</style>

      {/* Afterglow: one soft toon ring of light and a few drifting motes. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="cf-ring absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-0">
          <div
            className="h-[70vmin] w-[70vmin] rounded-full border-2 border-sage/40"
            style={{
              boxShadow: LOW_POWER
                ? "0 0 0 10px rgba(156,191,163,0.05)"
                : "0 0 0 10px rgba(156,191,163,0.05), 0 0 80px 4px rgba(156,191,163,0.18), inset 0 0 60px rgba(156,191,163,0.12)",
              animation: "cf-breathe 7s ease-in-out infinite",
            }}
          />
        </div>
        {MOTES.map((m, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-sage"
            style={{
              left: `${m.left}%`,
              top: `${m.top}%`,
              width: m.size,
              height: m.size,
              animation: `cf-drift ${m.dur}s linear ${m.delay}s infinite`,
            }}
          />
        ))}
      </div>

      <div className="relative m-auto w-full max-w-4xl px-5 py-24 text-center md:px-8">
        <p className="cf-kicker mb-4 text-sm font-semibold tracking-wide text-sage opacity-0">Contact</p>
        <h2 aria-label={HEADING} className="text-5xl font-semibold tracking-tight md:text-7xl">
          {HEADING.split("").map((ch, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="cf-letter inline-block origin-bottom opacity-0"
              style={{ whiteSpace: "pre" }}
            >
              {ch}
            </span>
          ))}
        </h2>
        <p className="cf-line mx-auto mt-6 max-w-xl text-lg leading-relaxed text-neutral-400 opacity-0 md:text-xl">
          Have a role, a project, or a question? Email is the fastest way to reach me.
        </p>

        <a
          href={`mailto:${profile.email}`}
          className="cf-email mt-10 inline-block text-2xl font-medium tracking-tight text-white underline decoration-sage/50 underline-offset-8 opacity-0 transition-colors hover:text-sage md:text-4xl"
        >
          {profile.email}
        </a>

        <div className="mt-12 flex flex-wrap justify-center gap-3">
          <Magnetic>
            <a href={profile.links.linkedin} target="_blank" rel="noopener noreferrer" className={pill}>
              LinkedIn <ArrowUpRight size={16} />
            </a>
          </Magnetic>
          <Magnetic>
            <a href={profile.links.github} target="_blank" rel="noopener noreferrer" className={pill}>
              GitHub <ArrowUpRight size={16} />
            </a>
          </Magnetic>
          <Magnetic>
            <a href={show.spotify} target="_blank" rel="noopener noreferrer" className={pill}>
              <SpotifyIcon size={16} /> Spotify
            </a>
          </Magnetic>
          <Magnetic>
            <a href={show.youtube} target="_blank" rel="noopener noreferrer" className={pill}>
              <Youtube size={16} /> YouTube
            </a>
          </Magnetic>
          <Magnetic>
            <button type="button" onClick={onOpenResume} className={pill}>
              Résumé
            </button>
          </Magnetic>
        </div>
      </div>

      <footer className="cf-foot relative mx-auto flex w-full max-w-6xl flex-col gap-2 px-5 pb-28 sm:pb-24 text-xs text-neutral-500 opacity-0 sm:flex-row sm:items-center sm:justify-between md:px-8">
        <p>
          © {new Date().getFullYear()} {profile.name}
        </p>
        <p>{profile.location}</p>
      </footer>
    </section>
  );
}
