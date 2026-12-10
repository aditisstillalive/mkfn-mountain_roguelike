#!/usr/bin/env bash
# Regenerates screenshots/ from shots.json: judge-check serves game/, fails on any console
# error, failed load or network request, and saves one 1280x800 render per scene. A PNG over
# the gate's 256 KiB is re-encoded (not edited) as a high-quality JPEG of the same pixels.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
mapfile -t names < <(python3 -I -c "import json;[print(s['name']) for s in json.load(open('shots.json'))]")
mapfile -t paths < <(python3 -I -c "import json;[print('/'+s['query']) for s in json.load(open('shots.json'))]")
node ~/.makefun/judge-check.mjs game "${paths[@]}" --shots "$tmp" --wait "${WAIT:-3000}"
mkdir -p screenshots
rm -f screenshots/*
i=0
for f in $(ls "$tmp" | sort); do
  name=${names[$i]}
  size=$(stat -c %s "$tmp/$f")
  if [ "$size" -le 262144 ]; then cp "$tmp/$f" "screenshots/${name%.*}.png"
  else python3 -I -c "from PIL import Image;import sys;Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2],quality=92,subsampling=0)" "$tmp/$f" "screenshots/${name%.*}.jpg"; fi
  i=$((i+1))
done
ls -l screenshots
