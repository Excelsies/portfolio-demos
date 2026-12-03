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
    still chladni 24.07          # 70 ms after the accent kick of bar 13, on a high lead note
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
  *) echo "usage: $0 stills|clips"; exit 1 ;;
esac
