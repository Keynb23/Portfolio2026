import { useState } from "react";
import { ArrowUpRight, Moon, Play, Youtube } from "lucide-react";
import { show } from "../../content";
import CardShell from "./CardShell";

function SpotifyIcon({ size = 16 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-1.02-.12-1.14-.6-.12-.48.12-1.02.6-1.14C9.6 9.9 15 10.56 18.72 12.84c.36.18.54.78.24 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3z" />
    </svg>
  );
}

// Thumbnail until clicked, then the real (nocookie) YouTube player.
function Player({ episode, playing, onPlay }) {
  const [thumb, setThumb] = useState("hqdefault");
  if (playing) {
    return (
      <iframe
        key={episode.youtubeId}
        className="absolute inset-0 h-full w-full"
        src={`https://www.youtube-nocookie.com/embed/${episode.youtubeId}?autoplay=1&rel=0`}
        title={`${show.name}, Ep. ${episode.number}: ${episode.title}`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
      />
    );
  }
  return (
    <button
      type="button"
      onClick={onPlay}
      className="group absolute inset-0 cursor-pointer"
      aria-label={`Play Ep. ${episode.number}: ${episode.title}`}
    >
      <img
        key={episode.youtubeId}
        src={`https://i.ytimg.com/vi/${episode.youtubeId}/${thumb}.jpg`}
        onError={() => setThumb("mqdefault")}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover opacity-75 transition duration-500 group-hover:opacity-100"
      />
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid h-12 w-12 place-items-center rounded-full border-2 border-(--c-light) bg-ink/70 shadow-[3px_3px_0_0_var(--c-base)] transition group-hover:scale-110">
          <Play size={18} className="translate-x-0.5" fill="currentColor" />
        </span>
      </span>
    </button>
  );
}

const pill =
  "inline-flex items-center gap-2 rounded-full border-2 border-white/20 px-4 py-1.5 text-[13px] font-medium transition-colors";

export default function PodcastCard({ station, tall }) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const episode = show.episodes[active];

  const player = (
    <div data-pop className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-neutral-900">
      <Player episode={episode} playing={playing} onPlay={() => setPlaying(true)} />
    </div>
  );

  const episodes = (
    <>
      <h3 data-pop className="mb-1 text-[11px] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
        Episodes
      </h3>
      <ol className="divide-y divide-white/10 border-y border-white/10">
        {show.episodes.map((ep, i) => {
          const isActive = i === active;
          return (
            <li key={ep.youtubeId} data-pop>
              <button
                type="button"
                onClick={() => {
                  setActive(i);
                  setPlaying(true);
                }}
                aria-current={isActive ? "true" : undefined}
                className="group/ep flex w-full cursor-pointer items-center gap-3 py-2 text-left"
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    isActive ? "bg-(--c-light) text-ink" : "bg-white/5 text-neutral-400 group-hover/ep:bg-white/10"
                  }`}
                >
                  {String(ep.number).padStart(2, "0")}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold tracking-tight">{ep.title}</span>
                  <span className="block text-xs text-neutral-500">{ep.topic}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );

  const links = (
    <div data-pop className="flex flex-wrap gap-2.5">
      <a
        href={show.spotify}
        target="_blank"
        rel="noopener noreferrer"
        className={`${pill} hover:border-[#1db954] hover:bg-[#1db954] hover:text-ink`}
      >
        <SpotifyIcon /> Spotify
      </a>
      <a
        href={show.youtube}
        target="_blank"
        rel="noopener noreferrer"
        className={`${pill} hover:border-white hover:bg-white hover:text-ink`}
      >
        <Youtube size={16} aria-hidden="true" /> YouTube <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </div>
  );

  const about = (
    <>
      <p data-pop className="mb-2 text-sm font-semibold text-(--c-accent)">
        {show.tagline}
      </p>
      <p data-pop className="text-[13px] leading-[1.5] text-neutral-300">
        {show.description}
      </p>
    </>
  );

  return (
    <CardShell station={station} tall={tall} eyebrow="After hours" icon={<Moon size={13} aria-hidden="true" />} title={`${show.name}.`}>
      {tall ? (
        <div className="space-y-4">
          <div>{about}</div>
          {player}
          <div>{episodes}</div>
          {links}
        </div>
      ) : (
        <div className="grid h-full grid-cols-[1fr_1.15fr] gap-7">
          <div className="flex flex-col">
            {about}
            <div className="mt-auto">{links}</div>
          </div>
          <div className="space-y-4">
            {player}
            <div>{episodes}</div>
          </div>
        </div>
      )}
    </CardShell>
  );
}
