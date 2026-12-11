import { useEffect, useRef } from "react";

// The Blender keyhole intro (public/intro). It ends on pure white, which
// hands off to SpaceApp's white screen → the camera staring into the sun.
// Plays once per browser session; onDone fires when it ends, fails, or is
// skipped, and is what starts the rest of the opening.

function pickVideo() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (h > w) return w >= 700 ? "tablet_portrait_1536x2048" : "mobile_1080x1920";
  return w / h < 1.5 ? "tablet_landscape_2048x1536" : "desktop_1920x1080";
}

export const introAlreadyPlayed = () => sessionStorage.getItem("intro-played") === "1";

export default function IntroVideo({ onDone }) {
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      sessionStorage.setItem("intro-played", "1");
      // Last frame is pure white; swap to the (identical) white layer below.
      if (rootRef.current) rootRef.current.style.display = "none";
      onDone();
    };
    video.addEventListener("ended", finish);
    video.addEventListener("error", finish, true);
    // Autoplay can be refused (e.g. data saver): don't leave a black screen.
    video.play()?.catch(finish);
    const skip = (e) => {
      if (e.type === "keydown" && !["Escape", "Enter", " "].includes(e.key)) return;
      finish();
    };
    window.addEventListener("keydown", skip);
    return () => {
      video.removeEventListener("ended", finish);
      video.removeEventListener("error", finish, true);
      window.removeEventListener("keydown", skip);
    };
  }, [onDone]);

  const name = pickVideo();
  return (
    <div ref={rootRef} className="fixed inset-0 z-[110] bg-black">
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        preload="auto"
        aria-hidden="true"
        className="block h-full w-full object-cover"
      >
        <source src={`/intro/intro_${name}.webm`} type="video/webm" />
        <source src={`/intro/intro_${name}.mp4`} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={() => videoRef.current?.dispatchEvent(new Event("ended"))}
        className="absolute right-5 bottom-5 cursor-pointer rounded-full border border-white/20 px-4 py-1.5 text-xs text-white/60 transition-colors hover:border-white/60 hover:text-white"
      >
        Skip intro
      </button>
    </div>
  );
}
