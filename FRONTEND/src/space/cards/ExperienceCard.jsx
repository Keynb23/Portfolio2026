import { experience } from "../../content";
import CardShell from "./CardShell";

const label = "mb-2 text-[11px] font-semibold tracking-[0.14em] text-neutral-400 uppercase";

function Bullets({ items, className = "" }) {
  return (
    <ul className={`space-y-1.5 ${className}`}>
      {items.map((item) => (
        <li key={item} data-pop className="flex gap-2.5 text-[13px] leading-[1.45] text-neutral-300">
          <span className="mt-[0.6em] h-1 w-1 shrink-0 rounded-full bg-(--c-light)" aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

export default function ExperienceCard({ station, tall }) {
  const [main, ...rest] = experience;
  const [dev, qa] = main.roles;

  return (
    <CardShell station={station} tall={tall} eyebrow="Experience" title="Shipping features students use every day.">
      <div className="flex h-full flex-col">
        <div data-pop className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <h3 className="text-xl font-semibold tracking-tight">
            {main.company}
            <span className="ml-2 text-[13px] font-medium text-neutral-400">
              {qa.title} → {dev.title}
            </span>
          </h3>
          <p className="text-xs font-medium text-(--c-accent)">
            {main.period} · {main.location}
          </p>
        </div>

        {tall ? (
          <>
            <h4 data-pop className={label}>
              What I've worked on
            </h4>
            <ul className="mb-4 grid grid-cols-2 gap-2">
              {main.shipped.map((f) => (
                <li key={f.name} data-pop className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[13px] leading-snug font-semibold">
                  {f.name}
                </li>
              ))}
            </ul>
            <h4 data-pop className="mb-1.5 text-[13px] font-semibold text-(--c-light)">
              {dev.title}
            </h4>
            <Bullets items={dev.bullets.slice(0, 3)} className="mb-3" />
            <h4 data-pop className="mb-1.5 text-[13px] font-semibold text-(--c-light)">
              {qa.title}
            </h4>
            <Bullets items={qa.bullets.slice(0, 2)} />
          </>
        ) : (
          <div className="grid grid-cols-2 gap-7">
            <div>
              <h4 data-pop className={label}>
                What I've worked on
              </h4>
              <ul className="space-y-2">
                {main.shipped.map((f) => (
                  <li key={f.name} data-pop className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2">
                    <p className="text-[13.5px] font-semibold tracking-tight">{f.name}</p>
                    <p className="mt-0.5 text-xs leading-snug text-neutral-400">{f.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 data-pop className="mb-2 text-[13.5px] font-semibold text-(--c-light)">
                {dev.title}
              </h4>
              <Bullets items={dev.bullets.slice(0, 3)} className="mb-4" />
              <h4 data-pop className="mb-2 text-[13.5px] font-semibold text-(--c-light)">
                {qa.title}
              </h4>
              <Bullets items={qa.bullets.slice(0, 2)} />
            </div>
          </div>
        )}

        {rest.map((job) => (
          <div key={job.company} data-pop className="mt-auto border-t border-white/10 pt-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h3 className="text-base font-semibold tracking-tight">
                {job.company}
                <span className="ml-2 text-[13px] font-medium text-neutral-400">{job.roles[0].title}</span>
              </h3>
              <p className="text-xs font-medium text-(--c-accent)">{job.period}</p>
            </div>
            <p className="mt-1 text-[13px] leading-[1.45] text-neutral-300">{job.roles[0].bullets[0]}</p>
          </div>
        ))}
      </div>
    </CardShell>
  );
}
