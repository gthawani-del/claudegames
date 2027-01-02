#!/bin/sh
# Rebuilds models/, pictures/ and catalogue.js. Usage: PYTHON=<python with bpy> build.sh <work dir filled by fetch.sh> [item ...]
# With items named, only their pictures are drawn again. A picture takes about 20 s on one core.
set -eu
[ $# -ge 1 ] || { sed -n 2,3p "$0"; exit 1; }
work=$(cd "$1" && pwd)
shift
cd "$(dirname "$0")"
py=${PYTHON:-python3}
export PYTHONDONTWRITEBYTECODE=1
mkdir -p "$work/items" "$work/import"
"$py" blender/items.py "$work/mh/assets" "$work/items"
# the Meridian GT items need copies of the film's files in <work dir>/meridian (see blender/meridian.py); without them the models stay as they are
if [ -d "$work/meridian" ]; then "$py" blender/meridian.py "$work/meridian" "$work/items"; fi
node import.mjs "$work/import"
"$py" library.py "$work/items" "$work/import"
if [ $# = 0 ]; then set -- $(ls models | sed 's/\.glb$//'); fi
printf '%s\n' "$@" | xargs -P "$(nproc)" -n 1 "$py" blender/thumbs.py
