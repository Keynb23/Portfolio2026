import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { journey, outroProgress, OUTRO } from "./journey";
import { videoSize } from "./videoSize";

// The Blender black-hole outro (public/outro), scrubbed by scroll: where you
// are inside OUTRO picks the frame, so scrolling back plays it in reverse and
// stopping freezes it. Next / Previous scroll through it at the video's own
// pace (see flight.js), so it looks like normal playback.
//
// The camera has already turned into the pose the video was rendered from
// (outroPose, CameraRig), so frame 1 matches the live sky and the fade-in
// is invisible.
//
// Smooth scrubbing needs every frame stored as a full picture (keyframe):
// see blender/render_outro.sh. The video downloads once the hero has landed.
// If it can't load, nothing shows here and Blackout covers the outro.

// Fade in over the video's still opening beat (about 0.3 s of 6.25 s).
const FADE_IN = 0.04; // share of the outro
// Skip seeks smaller than half a frame (the video is 24 fps).
const MIN_SEEK = 0.5 / 24;

export default function OutroVideo() {
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const [isArmed, setIsArmed] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    const video = videoRef.current;
    const controller = new AbortController();
    const { signal } = controller;
    let isUnavailable = false;
    // Latched, not read live: during every seek readyState drops below 2
    // while the browser keeps painting the last frame. Reading it live hid
    // the video for each seek, so the scene flashed through on every frame.
    let hasFrame = video?.readyState >= 2;
    let isShown = null;
    let wantedTime = null;

    // A video can only run one seek at a time. Scrolling asks for a new
    // frame every tick, so keep only the latest request and apply it when
    // the current seek finishes ("seeked").
    const seek = () => {
      if (!video || video.seeking || wantedTime === null) return;
      if (Math.abs(video.currentTime - wantedTime) > MIN_SEEK) video.currentTime = wantedTime;
      wantedTime = null;
    };

    if (video) {
      video.addEventListener("seeked", seek, { signal });
      video.addEventListener("loadeddata", () => (hasFrame = true), { signal });
      // <source> errors don't bubble, so listen in the capture phase.
      video.addEventListener("error", () => (isUnavailable = true), { capture: true, signal });
    }

    const tick = () => {
      if (!isArmed) {
        if (journey.heroLandedAt && performance.now() > journey.heroLandedAt) setIsArmed(true);
        return;
      }
      const v = journey.value;
      const shouldShow = !isUnavailable && v > OUTRO.start && hasFrame;
      if (shouldShow !== isShown) {
        isShown = shouldShow;
        root.style.visibility = shouldShow ? "visible" : "hidden";
      }
      if (!shouldShow) return;

      const t = outroProgress(v);
      root.style.opacity = String(Math.min(1, t / FADE_IN));
      // Stop just short of the end: at exactly `duration` some browsers
      // show no frame at all.
      wantedTime = Math.min(t * video.duration, video.duration - 0.01);
      seek();
    };

    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      controller.abort();
    };
  }, [isArmed]);

  const name = videoSize();
  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[35] bg-black"
      style={{ opacity: 0, visibility: "hidden" }}
    >
      {isArmed && (
        <video ref={videoRef} muted playsInline preload="auto" className="block h-full w-full object-cover">
          <source src={`/outro/outro_${name}.webm`} type="video/webm" />
          <source src={`/outro/outro_${name}.mp4`} type="video/mp4" />
        </video>
      )}
    </div>
  );
}
