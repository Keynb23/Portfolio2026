#!/usr/bin/env bash
# Render the black-hole outro at all four sizes and encode it to match the
# intro: 24 fps, H.264 High + VP9 profile 0, yuv420p, BT.709 tagged with the
# sRGB transfer, no audio.
#
#   bash blender/render_outro.sh            (from the repo root, Git Bash)
#
# Needs blender (set BLENDER if it isn't the default install) and ffmpeg on PATH.
set -euo pipefail

BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT_DIR="$HERE/../FRONTEND/public/outro"
# Set FRAMES_ROOT to keep the PNG frames: a size whose frames are already
# there is only re-encoded, which makes tuning CRF quick.
if [[ -z "${FRAMES_ROOT:-}" ]]; then
  FRAMES_ROOT="$(mktemp -d)"
  trap 'rm -rf "$FRAMES_ROOT"' EXIT
fi
mkdir -p "$OUT_DIR"

# RGB → YUV must use the BT.709 matrix (ffmpeg's default is BT.601, which
# would shift every color slightly), and the tags must say so.
COLOR=(-vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"
  -color_primaries bt709 -color_trc iec61966-2-1 -colorspace bt709 -color_range tv)
# Frame 125 (n=124) is the first pure-black frame: coding it from scratch
# keeps leftovers of the busy frames before it out of the black tail.

# name width height mp4_crf webm_crf: these keep every file
# under ~320 KB (the intro spans 90–316 KB); override with MP4_CRF / WEBM_CRF.
SIZES=(
  "desktop_1920x1080 1920 1080 ${MP4_CRF:-35} ${WEBM_CRF:-53}"
  "tablet_landscape_2048x1536 2048 1536 ${MP4_CRF:-36} ${WEBM_CRF:-53}"  # largest frame: one notch more
  "tablet_portrait_1536x2048 1536 2048 ${MP4_CRF:-35} ${WEBM_CRF:-53}"
  "mobile_1080x1920 1080 1920 ${MP4_CRF:-35} ${WEBM_CRF:-53}"
)

for entry in "${SIZES[@]}"; do
  read -r name w h mp4_crf webm_crf <<<"$entry"
  frames="$FRAMES_ROOT/$name"
  mkdir -p "$frames"
  if [[ ! -f "$frames/f_0150.png" ]]; then
    echo "== $name: rendering"
    "$BLENDER" --factory-startup -b --python "$HERE/outro.py" -- --w "$w" --h "$h" --out "$frames/f_" | grep -E "RENDERED|Error"
  fi
  echo "== $name: encoding"
  ffmpeg -v error -y -framerate 24 -i "$frames/f_%04d.png" "${COLOR[@]}" \
    -force_key_frames "expr:eq(n,124)" -c:v libx264 -profile:v high -preset slow -crf "$mp4_crf" -movflags +faststart -an \
    "$OUT_DIR/outro_$name.mp4"
  ffmpeg -v error -y -framerate 24 -i "$frames/f_%04d.png" "${COLOR[@]}" \
    -force_key_frames "expr:eq(n,124)" -c:v libvpx-vp9 -profile:v 0 -b:v 0 -crf "$webm_crf" -row-mt 1 -deadline good -cpu-used 1 -an \
    "$OUT_DIR/outro_$name.webm"
done
ls -la "$OUT_DIR"
