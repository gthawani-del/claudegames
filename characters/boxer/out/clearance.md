# Clipping check, dressed boxer (Jan 2, 2027)

Baku 0.7.5 `spatial.clearance`, every frame, on the evaluated meshes of `jab_test.blend` and
`comeback.blend` (`check_clearance.sh`). "Skin" is what is visible: skin fully under the vest,
shorts, boots and gloves is hidden. Negative = penetration depth. Raw results:
`jab_clearance.jsonl`, `comeback_clearance.jsonl`.

## Jab (90 frames)

| Pair | Frames | Deepest |
|---|---|---|
| Skin vs vest | 5 (8-12) | 0.6 mm at 9 (upper arm against the ribs in the wind-up) |
| Lead glove vs gamcha | 2 (43-44) | 0.3 mm at 44 (glove brushing the cloth on the way back to guard) |
| Everything else (headgear, gamcha, shorts, boots, gloves, tape vs skin; gloves vs headgear, each other, floor) | 0 | clear |

## Comeback (507 frames: fall, get up, guard)

| Pair | Frames | Deepest | Where |
|---|---|---|---|
| Lead glove vs floor | 157 (163-333) | 42.2 mm at 299 | hand pushing on the floor to get up: the mocap hand is on the floor, the glove is bigger than the hand |
| Rear glove vs floor | 47 (296-343) | 25.7 mm at 329 | same |
| Rear glove vs skin | 8 (107-119) | 16.1 mm at 118 | glove pressing into his thigh as he sits up |
| Lead glove vs skin | 19 (1-136) | 14.4 mm at 4 | glove into his chest/thigh in the fall and sit-up |
| Skin vs shorts | 314 (1-422) | 1.5 mm at 110 | deep knee bends, thigh folding onto calf |
| Skin vs vest | 156 (1-429) | 1.6 mm at 204 | arm against the torso while lying and rolling |
| Skin vs boots | 25 (252-279) | 1.6 mm at 254 | kneeling, calf against the boot top |
| Skin vs tape | 16 (108-136) | 0.6 mm | with the glove contacts above |
| Lead glove vs gamcha | 2 (460-461) | 0.1 mm | brushing in guard |
| Headgear vs skin, gamcha vs skin, gloves vs headgear, glove vs glove | 0 | clear | |

The 1-2 mm cloth contacts are folds the eye doesn't see. The glove contacts with the floor and his own
thighs are visible; fixing them needs the arms adjusted (an IK pass that keeps the gloves on the floor
and off the thighs), which is not done yet.
