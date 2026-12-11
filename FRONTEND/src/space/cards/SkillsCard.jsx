import { skills } from "../../content";
import CardShell from "./CardShell";

function Group({ s, tall }) {
  return (
    <div>
      <h3 data-pop className="mb-2.5 text-[12px] font-semibold tracking-[0.14em] text-(--c-light) uppercase">
        {s.group}
      </h3>
      <ul className={`flex flex-wrap ${tall ? "gap-2" : "gap-2.5"}`}>
        {s.items.map((item) => (
          <li
            key={item}
            data-pop
            className={`rounded-full border-2 border-white/15 bg-white/5 font-medium tracking-tight shadow-[2px_2px_0_0_var(--c-shade)] transition-colors hover:border-(--c-light) ${
              tall ? "px-3 py-1 text-[13px]" : "px-4 py-2 text-[17px]"
            }`}
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Libraries is the long list; it gets the full-width row.
export default function SkillsCard({ station, tall }) {
  const big = skills.filter((s) => s.items.length > 4);
  const small = skills.filter((s) => s.items.length <= 4);

  return (
    <CardShell station={station} tall={tall} eyebrow="Skills" title="The tools I use every day.">
      <div className={tall ? "space-y-4" : "space-y-9 pt-2"}>
        {big.map((s) => (
          <Group key={s.group} s={s} tall={tall} />
        ))}
        <div className={tall ? "grid grid-cols-2 gap-x-4 gap-y-4" : "grid grid-cols-2 gap-x-10 gap-y-9"}>
          {small.map((s) => (
            <Group key={s.group} s={s} tall={tall} />
          ))}
        </div>
      </div>
    </CardShell>
  );
}
