import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { MousePointerClick } from "lucide-react";
import { journey, stations, lockCard } from "./journey";
import { hosts, layoutMode, HINT } from "./cardLayout";
import ExperienceCard from "./cards/ExperienceCard";
import ProjectsCard from "./cards/ProjectsCard";
import SkillsCard from "./cards/SkillsCard";
import PodcastCard from "./cards/PodcastCard";

const CARDS = {
  experience: ExperienceCard,
  work: ProjectsCard,
  skills: SkillsCard,
  podcast: PodcastCard,
};
const INTERACTIVE = "a,button,iframe,input,textarea,select,summary,[data-no-lock]";

function useTall() {
  const get = () => layoutMode(window.innerWidth / Math.max(1, window.innerHeight)) === "tall";
  const [tall, setTall] = useState(get);
  useEffect(() => {
    const onResize = () => setTall(get());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return tall;
}

function lockOn(e, id) {
  if (e.target.closest(INTERACTIVE)) return;
  if (window.getSelection()?.toString()) return; // they were selecting text
  if (journey.lock.id === id && journey.lock.amount > 0.5) return;
  lockCard(gsap, id);
  window.dispatchEvent(new Event("space:lock")); // arms "scroll to unlock" (LockControls)
}

// The in-world sign between the hero and the first card.
function LockHint() {
  return (
    <div style={{ width: HINT.cssW }} className="flex justify-center">
      <p
        role="note"
        className="inline-flex items-center gap-5 whitespace-nowrap rounded-full border-[3px] border-sage/70 bg-ink/85 py-5 pr-10 pl-6 text-[36px] leading-tight font-semibold tracking-tight text-white shadow-[6px_6px_0_0_var(--color-forest)]"
      >
        <span
          aria-hidden="true"
          className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-[3px] border-sage bg-forest text-sand"
        >
          <MousePointerClick size={32} strokeWidth={2.4} />
        </span>
        <span>
          Click a card to lock onto it. <span className="text-sage">Just scroll to unlock</span>
        </span>
      </p>
    </div>
  );
}

// Renders the card content (from the main React tree) into the host
// elements that CardsInSpace places in the 3D scene.
export default function CardPortals() {
  const tall = useTall();
  return (
    <>
      {stations.map((s) => {
        const Card = CARDS[s.id];
        const host = hosts[s.id];
        if (!Card || !host) return null;
        return createPortal(
          <div onClick={(e) => lockOn(e, s.id)}>
            <Card station={s} tall={tall} />
          </div>,
          host,
          s.id
        );
      })}
      {hosts.hint && createPortal(<LockHint />, hosts.hint, "hint")}
    </>
  );
}
