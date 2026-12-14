// Which pre-rendered size of a Blender video (intro / outro) fits this
// screen. Both videos ship in the same four sizes: see
// docs/how-to/render-blender-space-assets.md.
export function videoSize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (h > w) return w >= 700 ? "tablet_portrait_1536x2048" : "mobile_1080x1920";
  return w / h < 1.5 ? "tablet_landscape_2048x1536" : "desktop_1920x1080";
}

// The outro was rendered with this vertical field of view.
export const VIDEO_FOV = 60;

// The vertical FOV the live camera needs so the scene lines up with the
// outro video as the browser shows it (object-fit: cover).
//
// Cover scales the video until it fills the screen, cropping whichever side
// overflows. If the screen is wider than the video, the video's top and
// bottom are cropped, so less of its 60° is visible: the camera has to
// narrow to match (e.g. 16:9 video in a 1.94:1 window → about 55.7°). If the
// screen is narrower, the sides are cropped and 60° already matches.
export function outroFov(viewW, viewH) {
  const [w, h] = videoSize().split("_").pop().split("x").map(Number);
  const scale = Math.max(viewW / w, viewH / h);
  const visible = viewH / (h * scale); // share of the video's height on screen, ≤ 1
  const halfFov = (VIDEO_FOV / 2) * (Math.PI / 180);
  return 2 * Math.atan(Math.tan(halfFov) * visible) * (180 / Math.PI);
}
