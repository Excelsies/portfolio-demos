#!/bin/bash
# Stills and clips of the Fieldwork demo, on the page's manual clock (see fieldwork-dev/browser/capture.py).
# Needs the repository served on 127.0.0.1:8191 and an Xvfb on :191. Moments come from the demo track
# (fieldwork-dev/scripts/moments.mjs): seconds on the manual clock, first pass of the loop.
#   bash fieldwork-dev/scripts/capture_all.sh stills
#   bash fieldwork-dev/scripts/capture_all.sh clips
set -e
cd "$(dirname "$0")/../browser"
MEDIA="${MEDIA:-$HOME/.cache/portfolio-media/fieldwork}"
mkdir -p "$MEDIA/_source"

still() {  # viz seconds [capture.py options]
  local viz=$1 t=$2; shift 2
  python capture.py still "$viz" "$t" "$MEDIA/_source/$viz-still.png" "$@"
}

clip() {  # viz start_seconds duration
  local viz=$1 start=$2 dur=$3
  local frames="$MEDIA/_source/$viz-frames"
  rm -rf "$frames"
  python capture.py clip "$viz" "$start" "$dur" "$frames"
  ffmpeg -y -loglevel error -framerate 30 -i "$frames/%04d.png" -c:v ffv1 -an "$MEDIA/_source/$viz-clip.mkv"
  rm -rf "$frames"
}

case "$1" in
  stills)
    still chladni 18.4           # the breakdown: no hits for a while, the sand has settled into the figure of the held note
    still murmuration 24.81      # 0.3 s after a falcon strike in the loud section
    still plotter 43.5 --param grid=3x2   # five finished figures, the sixth being drawn
    still misregister 12.07      # 70 ms after a kick of the groove, under a held chord
    still soapfilm 26.0          # plumes risen and curled in the loud section
    still miura 24.6             # 0.6 s after the accent kick of bar 13
    still isobar 7.9             # the low born at 0 s is 16 beats old; 1600 px wide, so labels and barbs show
    still kelir 8.35             # 80 ms after a bass-led hit
    ;;
  clips)
    clip murmuration 8 14
    clip soapfilm 24 14
    clip miura 20 14
    clip kelir 28 14
    ;;
  publish)  # the stills as JPEG (quality 90) and the clips as H.264 CRF 28 beside the lossless sources
    for f in "$MEDIA"/_source/*-still.png; do
      python -c "from PIL import Image; import sys; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], quality=90, optimize=True)" "$f" "$MEDIA/$(basename "$f" -still.png).jpg"
    done
    for f in "$MEDIA"/_source/*-clip.mkv; do
      v=$(basename "$f" -clip.mkv)
      ffmpeg -y -loglevel error -i "$f" -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -an -movflags +faststart "$MEDIA/$v.mp4"
      echo "$v $(stat -c %s "$MEDIA/$v.mp4") bytes"
    done
    ;;
  *) echo "usage: $0 stills|clips|publish"; exit 1 ;;
esac
