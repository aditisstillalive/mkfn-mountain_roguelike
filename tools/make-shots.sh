#!/usr/bin/env bash
# Regenerates screenshots/ from tools/shots.json by replaying key presses in the real game
# (tools/capture.mjs), then runs judge-check on the same seeds' start pages. A PNG over the
# gate's 256 KiB is re-encoded (not edited) as a high-quality JPEG of the same pixels.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
node tools/capture.mjs "$tmp" ${1:+"$1"}   # optional argument: a Chromium binary
mapfile -t paths < <(python3 -I -c "import json;[print('/?seed=%d' % s['seed']) for s in json.load(open('tools/shots.json'))]")
node ~/.makefun/judge-check.mjs game / "${paths[@]}"
mkdir -p screenshots
rm -f screenshots/*
for f in $(ls "$tmp" | sort); do
  size=$(stat -c %s "$tmp/$f")
  if [ "$size" -le 262144 ]; then cp "$tmp/$f" "screenshots/$f"
  else python3 -I -c "from PIL import Image;import sys;Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2],quality=92,subsampling=0)" "$tmp/$f" "screenshots/${f%.*}.jpg"; fi
done
ls -l screenshots
