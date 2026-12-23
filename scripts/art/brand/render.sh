#!/usr/bin/env bash
# Draws the logo and ray-traces the link-preview picture. About 25 minutes on two CPU cores.
#   pip install bpy numpy OpenEXR pillow fonttools brotli
#   npm run build:demo   (the campus comes out of the built site)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; export BRAND_WORK="${BRAND_WORK:-/tmp/ssn-brand}"; mkdir -p "$BRAND_WORK/data" "$BRAND_WORK/mini"
cd "$here/../../.."
python3 - "$BRAND_WORK/sans700.ttf" <<'P'
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
f = instantiateVariableFont(TTFont('node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2'), {'wght': 700}); f.flavor = None; f.save(sys.argv[1])
P
python3 "$here/mark.py" "$BRAND_WORK/sans700.ttf"
export SPLASH_WORK="$BRAND_WORK" MINI_WORK="$BRAND_WORK/mini"
gcc -O3 -march=native -ffast-math -fopenmp "$here/../splash/sky.c" -o "$BRAND_WORK/sky" -lm
python3 -c "from PIL import Image; Image.open('apps/web/public/world-art/foliage.webp').save('$BRAND_WORK/data/foliage.png')"
node "$here/../splash/trees.mjs"; node "$here/../splash/export.mjs"; node "$here/../miniature/capture.mjs"; node "$here/vehicles.mjs"
"$BRAND_WORK/sky" "$BRAND_WORK/pano.bin" 1536 768 pano 1 0 -1.9 0.62 2 .50 .47 .33 .27
python3 - <<'P'
import os, numpy as np, OpenEXR
w = os.environ['BRAND_WORK']; a = np.fromfile(w + '/pano.bin', np.float32).reshape(768, 1536, 3)
OpenEXR.File({'compression': OpenEXR.ZIP_COMPRESSION, 'type': OpenEXR.scanlineimage}, {'RGB': a}).write(w + '/pano.exr')
P
python3 "$here/scene.py" "$BRAND_WORK/preview.exr" .8 100
python3 "$here/grade.py" "$BRAND_WORK/preview.exr" "$BRAND_WORK/preview.png"
node "$here/compose.mjs" "$BRAND_WORK/preview.png"
