import { ArrowUpRight } from "lucide-react";
import { featuredProjects, moreProjects } from "../../content";
import CardShell from "./CardShell";

function TextLink({ href, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group/link inline-flex items-center gap-1 text-[13px] font-semibold text-(--c-light) hover:underline hover:underline-offset-4"
    >
      {children}
      <ArrowUpRight
        size={14}
        aria-hidden="true"
        className="transition-transform group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5"
      />
    </a>
  );
}

function Featured({ p, tall }) {
  return (
    <article data-pop className="flex flex-col rounded-2xl border border-white/10 bg-white/5 p-4">
      <p className="text-[11px] font-semibold tracking-wide text-(--c-accent) uppercase">{p.kind}</p>
      <h3 className="mt-1 text-lg leading-tight font-semibold tracking-tight">{p.name}</h3>
      <p className="mt-1.5 text-[13px] leading-[1.45] text-neutral-300">{p.description}</p>
      {!tall && <p className="mt-1.5 text-xs leading-snug text-neutral-400">{p.bullets[0]}</p>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <ul className="flex flex-wrap gap-1.5" aria-label="Built with">
          {p.tech.map((t) => (
            <li key={t} className="rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-neutral-300">
              {t}
            </li>
          ))}
        </ul>
        <div className="flex gap-4">
          {p.live && <TextLink href={p.live}>Visit</TextLink>}
          <TextLink href={p.source}>Source</TextLink>
        </div>
      </div>
    </article>
  );
}

export default function ProjectsCard({ station, tall }) {
  return (
    <CardShell station={station} tall={tall} eyebrow="Selected work" title="Projects built with care.">
      <div className="flex h-full flex-col">
      <div className={`grid gap-3 ${tall ? "" : "grid-cols-2"}`}>
        {featuredProjects.map((p) => (
          <Featured key={p.name} p={p} tall={tall} />
        ))}
      </div>

      <h3 data-pop className="mt-auto pt-5 mb-2 text-[11px] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
        More projects
      </h3>
      <ul className={tall ? "divide-y divide-white/10 border-y border-white/10" : "grid grid-cols-3 gap-3"}>
        {moreProjects.map((p) => (
          <li key={p.name} data-pop className={tall ? "" : "h-full"}>
            <a
              href={p.source}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${p.name} on GitHub`}
              className={`group/more flex items-start justify-between gap-3 transition-colors ${
                tall ? "py-2.5" : "h-full rounded-xl border border-white/10 p-3 hover:border-(--c-light)/60"
              }`}
            >
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold tracking-tight group-hover/more:text-(--c-light)">
                  {p.name}
                </span>
                {!tall && <span className="mt-0.5 block text-xs leading-snug text-neutral-400">{p.description}</span>}
                <span className="mt-1 block text-[11px] text-neutral-500">{p.tech.join(" · ")}</span>
              </span>
              <ArrowUpRight
                size={15}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-neutral-500 transition group-hover/more:-translate-y-0.5 group-hover/more:text-(--c-light)"
              />
            </a>
          </li>
        ))}
      </ul>
      </div>
    </CardShell>
  );
}
