#!/usr/bin/env bash
# Renders the loading-screen art and writes it to apps/web/public/splash. About 40 minutes on two CPU cores.
#   pip install bpy numpy opencv-python-headless OpenEXR pillow pillow-avif-plugin
#   npm run build:demo   (the camera move and the campus models come out of the built site)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; export SPLASH_WORK="${SPLASH_WORK:-/tmp/ssn-splash}"; mkdir -p "$SPLASH_WORK/data"
cd "$here"
gcc -O3 -march=native -ffast-math -fopenmp sky.c -o "$SPLASH_WORK/sky" -lm
cp ../../../apps/web/public/world/phase-1/forest.bin "$SPLASH_WORK/data/"
python3 -c "from PIL import Image; Image.open('../../../apps/web/public/world-art/foliage.webp').save('$SPLASH_WORK/data/foliage.png')"
node trees.mjs; node export.mjs; node pose.mjs
"$SPLASH_WORK/sky" "$SPLASH_WORK/pano.bin" 1536 768 pano 1 0 -1.9 0.62 2 .50 .47 .33 .27
python3 - <<'P'
import os, numpy as np, OpenEXR
w = os.environ['SPLASH_WORK']; a = np.fromfile(w + '/pano.bin', np.float32).reshape(768, 1536, 3)
OpenEXR.File({'compression': OpenEXR.ZIP_COMPRESSION, 'type': OpenEXR.scanlineimage}, {'RGB': a}).write(w + '/pano.exr')
P
python3 scene.py plate "$SPLASH_WORK/F_plate.exr" 1 130
python3 front.py boat "$SPLASH_WORK/F_boat.exr" 1 150
python3 front.py lotus "$SPLASH_WORK/F_lotus.exr" 1 110
python3 front.py under "$SPLASH_WORK/F_under.exr" .6 90
python3 assemble.py F_
