#!/bin/bash
# Baku's spatial.clearance over every frame of a rendered take's .blend: each piece of gear against
# his (visible) skin, the gloves against his headgear, gamcha and each other, and the gloves against
# the floor. Writes one JSON result per line to $2.
#   BAKU=path/to/ba ./check_clearance.sh out/jab/jab_test.blend out/jab_clearance.jsonl [frame_step]
set -euo pipefail
BLEND=$(readlink -f "$1"); OUTF=$2; STEP=${3:-1}
BA=${BAKU:-ba}
export BAKU_RUNTIME_DIR=${BAKU_RUNTIME_DIR:-/tmp/baku}
S=clear_$$
"$BA" --session $S session.open --path "$BLEND" > /dev/null
read FS FE < <("$BA" --session $S script.run --code 'return [C.scene.frame_start, C.scene.frame_end]' | python3 -c 'import json,sys; r=json.load(sys.stdin); v=r.get("result", r.get("value", r)); print(*v)')
: > "$OUTF"
run () {  # name pairs-json; Baku takes at most 256 frames a call, so sweep in chunks
  local a=$FS
  while [ $a -le $FE ]; do
    local b=$(( a + 255 * STEP )); [ $b -gt $FE ] && b=$FE
    "$BA" --session $S spatial.clearance --frame-start $a --frame-end $b --frame-step $STEP --pairs "$2" \
      | python3 -c 'import json,sys; r=json.load(sys.stdin); r["check"]=sys.argv[1]; print(json.dumps(r))' "$1" >> "$OUTF"
    a=$(( b + STEP ))
  done
}
run gear_vs_skin '[["Human","Headgear"],["Human","Gamcha"],["Human","Vest"],["Human","Shorts"],["Human","Boots"],["Human","LeftGlove"],["Human","RightGlove"],["Human","LeftTape"],["Human","RightTape"]]'
run gear_vs_gear '[["Headgear","Gamcha"],["LeftGlove","Headgear"],["RightGlove","Headgear"],["LeftGlove","Gamcha"],["RightGlove","Gamcha"],["LeftGlove","RightGlove"]]'
run gloves_vs_floor '[["LeftGlove","Floor"],["RightGlove","Floor"]]'
"$BA" --session $S session.shutdown > /dev/null || true
python3 - "$OUTF" <<'PY'
import json, sys, collections
checks = collections.OrderedDict()
for line in open(sys.argv[1]):
    r = json.loads(line)
    bad = checks.setdefault(r["check"], collections.defaultdict(list))
    for x in r["results"]:
        if x["state"] == "INTERSECTING":
            bad[tuple(r["pairs"][x["pair"]])].append((x["frame"], round(x["signed_distance_mm"], 1)))
for name, bad in checks.items():
    print(name, "intersecting frames:", "none" if not bad else "")
    for p, fr in bad.items():
        worst = min(fr, key=lambda t: t[1])
        print("   %s vs %s: %d frames, %s..%s, deepest %.1f mm at frame %d" % (p[0], p[1], len(fr), fr[0][0], fr[-1][0], worst[1], worst[0]))
PY
