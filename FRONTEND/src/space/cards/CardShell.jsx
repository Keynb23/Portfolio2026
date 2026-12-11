import { stations } from "../journey";
import { DESIGN, CARD_ZOOM } from "../cardLayout";

// The toon panel every station card shares: a fixed-size dark panel tinted
// with the planet's shade, a thick border in the planet's light color and a
// hard offset "sticker" shadow in its base color. Content must fit (no
// scrolling). It's laid out at DESIGN size and zoomed up so the 3D-scaled
// HTML stays crisp. Elements marked data-pop get the entrance flourish
// (see CardsInSpace). Clicking the card locks the camera onto it.
export default function CardShell({ station, eyebrow, title, icon, tall = false, children }) {
  const index = stations.indexOf(station) + 1;
  const size = tall ? DESIGN.tall : DESIGN.wide;
  const style = {
    "--c-base": station.colors.base,
    "--c-shade": station.colors.shade,
    "--c-light": station.colors.light,
    "--c-accent": station.colors.accent,
    width: size.w,
    height: size.h,
    zoom: CARD_ZOOM,
    background:
      "radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, var(--c-shade) 70%, transparent), transparent 70%), linear-gradient(160deg, #121214, #0b0b0c)",
  };

  return (
    <section
      id={station.id}
      aria-labelledby={`${station.id}-title`}
      style={style}
      className={`space-card group/card relative flex cursor-pointer flex-col overflow-hidden rounded-[28px] border-2 border-(--c-light)/70 text-white shadow-[7px_7px_0_0_var(--c-base)] transition-[border-color,box-shadow] duration-300 hover:border-(--c-light) hover:shadow-[9px_9px_0_0_var(--c-base),0_0_48px_-8px_var(--c-light)] in-data-locked:cursor-auto in-data-locked:border-(--c-light) in-data-locked:shadow-[7px_7px_0_0_var(--c-base),0_0_36px_-10px_var(--c-light)] ${
        tall ? "p-6" : "px-8 pt-7 pb-7"
      }`}
    >
      <div className={`flex items-center justify-between gap-4 ${tall ? "mb-3" : "mb-3"}`} data-pop>
        <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-(--c-light) uppercase">
          {/* Tiny toon planet: base fill, light rim, accent highlight */}
          <span
            aria-hidden="true"
            className="relative inline-block h-3.5 w-3.5 rounded-full border-2 border-(--c-light) bg-(--c-base)"
          >
            <span className="absolute top-0.5 left-0.5 h-1 w-1 rounded-full bg-(--c-accent)" />
          </span>
          {icon}
          {eyebrow}
        </p>
        <span aria-hidden="true" className="font-mono text-[11px] text-neutral-500">
          {String(index).padStart(2, "0")} / {String(stations.length).padStart(2, "0")}
        </span>
      </div>
      <h2
        id={`${station.id}-title`}
        data-pop
        className={`leading-tight font-semibold tracking-tight ${tall ? "mb-4 text-[22px]" : "mb-5 text-[28px]"}`}
      >
        {title}
      </h2>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}
