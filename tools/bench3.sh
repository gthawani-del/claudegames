#!/bin/bash
# Phase 3 benchmark sweep: baseline, defaults, leave-one-out per technique, forced-on extras. Sequential, one browser at a time.
OUT=${OUT:-/mnt/project-files/desert-racer/tools/bench_phase3.jsonl}
B=http://localhost:8768/index.html
run(){ Q=$1 LABEL=$2 SEC=$3 CAM=0 URL="$B?$4&b=1" timeout 400 node /mnt/project-files/desert-racer/tools/bench3.mjs 2>/dev/null | grep '^{' >> $OUT; }
LOWDEF="lightmap splatmap height_fog reflection_probes caustics rim_light roughness_split truck_dirt flag_sss tyre_tracks wind_sand distance_cull impostors terrain_chunks lod"
HIGHDEF="lightmap triplanar splatmap height_fog volumetric_fog reflection_probes planar_reflection caustics rim_light roughness_split truck_dirt flag_sss bloom exhaust_haze tyre_tracks sand_deform wind_sand distance_cull impostors terrain_chunks lod"
LOWEXTRA="triplanar volumetric_fog planar_reflection bloom exhaust_haze sand_deform"
for q in low high; do
  SEC=30; [ $q = high ] && SEC=45
  run $q base_fxall0_a $SEC "fxall=0"
  run $q defaults_a $SEC "drs_fixed=1"
  run $q defaults_drs $SEC ""
  DEF=$LOWDEF; [ $q = high ] && DEF=$HIGHDEF
  for t in $DEF; do run $q "minus_$t" $SEC "drs_fixed=1&nofx=$t"; done
  if [ $q = low ]; then for t in $LOWEXTRA; do run $q "plus_$t" $SEC "drs_fixed=1&fx=$t"; done; fi
  run $q base_fxall0_b $SEC "fxall=0"
  run $q defaults_b $SEC "drs_fixed=1"
done
echo DONE >> $OUT.done
