#!/usr/bin/env bash
# Rebuilds the AR model in apps/web/public/ar from the campus as it is now. About five minutes.
#   pip install numpy scipy opencv-python-headless pillow fonttools brotli embreex usd-core
#   npm run build:demo   (the model is photographed from the built site)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; export MINI_WORK="${MINI_WORK:-/tmp/ssn-miniature}"; mkdir -p "$MINI_WORK"
cd "$here/../../.."
node "$here/capture.mjs"
python3 "$here/build.py"
node "$here/life.mjs"
python3 "$here/pack.py"
node "$here/shrink.mjs"
python3 "$here/pack.py" usdz
