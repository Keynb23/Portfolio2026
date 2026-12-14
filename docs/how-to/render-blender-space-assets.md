# Render the space skybox and the black-hole outro in Blender

To re-render, run the scripts in `blender/` (from the repo root, Git Bash):

    blender --factory-startup -b --python blender/skybox.py -- --res 6144 --out skybox_6k.png
    bash blender/render_outro.sh

The skybox renders in Cycles (EEVEE has no panoramic camera); the outro
renders in EEVEE. The brief they were built from is below.

Paste everything below the line into Claude in the Blender session.

---

I need two Blender assets for my 3D portfolio site (React + three.js). The site
is a scroll-driven flight through stylized toon space. There is already an
intro video in `FRONTEND/public/intro/` that was made in Blender; **match its
look, frame rate, codecs and file sizes**. Probe those files first (ffprobe)
and open the intro's .blend if you can find it.

## Art direction (applies to both assets)

- **Style:** flat toon / cel-shaded illustration. Hard posterized bands (3–4
  steps), crisp edges, no photoreal glow, no smooth gradients, no film grain.
- **Palette (exact hex):**
  - background ink `#0a0a0a`, pure black `#000000` (outro end only)
  - white `#ffffff`, sand `#f1eee7`, sage `#9cbfa3`, gold `#e8c07d`
  - forest `#2f5d3a`, purple `#5b3f8a`, light purple `#a58bd6`
  - hot orange `#ff7a2f` (sparing accent only)
- **Color management:** View Transform **Standard**, Look None, Exposure 0,
  Gamma 1. Not Filmic or AgX; those shift the hex colors and the assets will
  not match the live scene.

## Asset 1: 360° skybox (static background)

A still equirectangular panorama the site wraps around the camera. It turns
with the camera but never gets closer, like real distant stars.

**Content**

- Ink `#0a0a0a` space, **sparse**: a few hundred small round star dots, mostly
  white/sand, some sage, a few gold. Tiny posterized falloff, no bloom.
- 10–20 chunky 4-point sparkles (astroid shape, concave sides) in sand, sage
  and gold, scattered.
- A few very faint posterized nebula wisps (forest/sage and purple/sage
  pairs, about 6–8% visible) **off to the sides only**.
- **Keep these regions clean (no nebula, no sparkles, only dim small dots):**
  - straight ahead, Blender **+Y**, within about 35°: the hero title sits
    over it.
  - toward the sun, direction Blender **(-110, -45, 55)** normalized, within
    about 40°. The site draws a live animated sun there; it must **not** be in
    the skybox.
- Static: no animation.

**Axes (critical)**

- Blender world axes map to the site as: Blender X = site X, Blender +Y = the
  direction of flight (site −Z), Blender +Z = up.
- Render with a Panoramic → **Equirectangular** camera at the world origin,
  rotation (90°, 0°, −90°): it faces **+X**. three.js and Blender's
  Environment Texture both read the image center as +X, so this layout
  needs no remapping on either side.
- **Do a debug pass first.** Render a version with big labeled markers: "+X"
  red, "−X" dark red, "+Y FWD" green, "−Y BACK" dark green, "+Z UP" blue,
  "−Z DOWN" dark blue. Save it as `skybox_debug.webp` so I can check
  orientation in the browser before you do the final render.

**Output** (put these in `FRONTEND/public/space/`)

| File | Size | Use |
|---|---|---|
| `skybox_6k.webp` | 6144×3072 | desktop |
| `skybox_4k.webp` | 4096×2048 | phones/tablets (GPU texture limit) |
| `skybox_debug.webp` | 4096×2048 | orientation check; kept in `blender/`, not shipped |

8-bit sRGB WebP, quality about 90. Check for banding in the nebula; nudge
quality up if needed. Target under about 1.5 MB for 6k. Mostly-black images
compress well.

## Asset 2: black-hole outro video (cutscene)

It plays when the visitor scrolls past the last planet. Scrolling is locked
while it plays, and when it ends the contact section fades in on pure black.

**Frame 1 must match the live site exactly**, so the cut is invisible:

- Use the **final `skybox_6k.webp` as the World background** (Environment
  Texture, Equirectangular, Strength 1). That makes the match automatic.
- Camera at the world origin, rotation (90°, 0°, 0°) (facing +Y, +Z up),
  **Sensor Fit: Vertical, vertical FOV 60°**, perspective. The site eases its
  camera into exactly this pose before the video starts.
- Frame 1: nothing but the skybox. Hold it still for about 0.3 s (the site
  crossfades in during that time).

**The shot (about 5–7 s): spaghettification at the event horizon**

1. The pull starts gently: stars begin to stretch into radial streaks toward
   the vanishing point at screen center.
2. It builds: toon speed lines (tapered comet spikes, white/sage/sand with
   occasional hot orange) rush past in a tube around the camera and swirl
   slightly. FOV widens from 60° toward about 100°.
3. A vignette closes in, with hard-edged toon bands rather than a soft blur.
   Optionally a thin glowing event-horizon ring.
4. Collapse to **pure `#000000`**, then hold black for the final ≥0.5 s.

**Output** (put these in `FRONTEND/public/outro/`): the same four aspect
ratios and codecs as the intro. Render each at its own aspect, all with
vertical FOV 60°:

- `outro_desktop_1920x1080.{webm,mp4}`
- `outro_tablet_landscape_2048x1536.{webm,mp4}`
- `outro_tablet_portrait_1536x2048.{webm,mp4}`
- `outro_mobile_1080x1920.{webm,mp4}`

No audio track. Keep file sizes in line with the intro's (roughly 90–320 KB
each).

## Done means

- The debug skybox has been checked in the browser before the final render.
- Every file above exists at the exact path and name given.
- The first frame of each outro, laid over a three.js render of the skybox
  from the same pose, shows no visible jump.
