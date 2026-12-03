#!/usr/bin/env bash
# Loudness-normalise a soundtrack (two-pass, -14 LUFS, -1.5 dBTP: the usual
# target for YouTube / Meta / web ads) and put it on the silent video.
#
#   ./mux.sh <silent.mp4> <mix.wav> <out.mp4> [width]
#
# With a width (e.g. 1280) the video is scaled down; otherwise it is copied as is.
set -euo pipefail
video=$1 mix=$2 out=$3 width=${4:-}

target="I=-14:TP=-1.5:LRA=11"
stats=$(ffmpeg -hide_banner -i "$mix" -af "loudnorm=$target:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
measured=$(printf '%s' "$stats" | python3 -c '
import json, sys
d = json.load(sys.stdin)
print("measured_I=%s:measured_TP=%s:measured_LRA=%s:measured_thresh=%s:offset=%s"
      % (d["input_i"], d["input_tp"], d["input_lra"], d["input_thresh"], d["target_offset"]))')

if [ -n "$width" ]; then
  vcodec=(-vf "scale=$width:-2:flags=lanczos" -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p)
else
  vcodec=(-c:v copy)
fi
ffmpeg -hide_banner -loglevel error -y -i "$video" -i "$mix" -map 0:v:0 -map 1:a:0 \
  "${vcodec[@]}" -af "loudnorm=$target:$measured:linear=true,aresample=48000" \
  -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart "$out"
echo "wrote $out"
