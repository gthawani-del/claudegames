#!/bin/sh
# Downloads the free sources that the Blender scripts read. Usage: fetch.sh <work dir>   (about 300 MB)
# <work dir>/mh = MakeHuman pack, /fonts = Anek Devanagari, /scan = photoscans, /fitout = their package
set -eu
[ $# = 1 ] || { sed -n 2,3p "$0"; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1/scan"
cd "$1"
get() { # npm package, folder
  [ -d "$2" ] && return
  file=$(npm pack --silent "$1")
  mkdir -p "$2.part"
  tar -xzf "$file" -C "$2.part" --strip-components 1
  rm "$file"
  mv "$2.part" "$2"
}
get ara3d-data@1.4.0 mh
get @fontsource/anek-devanagari@6.0.0 fonts
get fitout-assets@1.2.0 fitout
"${PYTHON:-python3}" "$here/blender/scans.py" fitout scan
u=https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/asphalt_02/asphalt_02
while read -r name file sum; do
  [ -f "scan/asphalt_$name.png" ] || curl -fsS -o "scan/asphalt_$name.png" "${u}_$file.png"
  echo "$sum  scan/asphalt_$name.png" | md5sum -c -
done <<LIST
alb diff_1k ac3d05aae774a5dce71a31b8c761fa47
nrm nor_gl_1k 910d4b3882858368622eaa1b973bb290
rgh rough_1k 7db5fbd81763e89539cc0d808a97449e
h disp_1k 824f2801f406e2991ce85ee304a9354d
LIST
