import json, sys, numpy as np, movement as mv
ln = np.linalg.norm; rig = json.load(open(sys.argv[1])); rig = rig.get('bones', rig); rng = np.random.default_rng(1)
def rest(v):
    y = np.subtract(v['tail']['default_position'], v['head']['default_position']); y /= ln(y); x = np.cross(y, rng.normal(size=3)); x /= ln(x); return np.stack([x, y, np.cross(x, y)], 1)
body = mv.Body({b: (v['head']['default_position'], v['tail']['default_position'], v['parent'] or None, rest(v)) for b, v in rig.items()})
clip = mv.Clip(sys.argv[2]); print('strikes', clip.strikes(top=6)); assert any(abs(f - 996) < 3 for _, f, _ in clip.strikes(top=200))
def lengths(t): return max(abs(ln(H[c] - H[b]) - ln(body.head[c] - body.head[b])) for f in range(0, t.n, 7) for H in [t.points(f)[0]] for b, c in (('LeftUpLeg','LeftLeg'),('LeftLeg','LeftFoot'),('RightArm','RightForeArm'),('RightForeArm','RightHand')))
t = mv.retarget(clip, body, 852, 3, hits=[(996, 1.0)]); e = [ln(H['LeftHand'] - H['LeftArm']) for H in (t.points(f)[0] for f in range(20, 42))]
print('hit wanted at frame 30, reach peaks at', 20 + int(np.argmax(e))); assert abs(20 + int(np.argmax(e)) - 30) <= 1
before = t.report(); t.lock_feet(); after = t.report(); print('before', before); print('after ', after); assert after['foot_slide_cm_per_frame'] < .15; assert lengths(t) < 1e-6
basis, loc = t.for_blender(); worst = 0
for f in range(0, t.n, 9):
    P = {}; H, T = t.points(f)
    for b in body.order:
        M = lambda R, p: np.block([[R, np.reshape(p, (3, 1))], [np.zeros((1, 3)), 1]]); r = M(body.rest[b], body.head[b]); p = body.parent[b]
        P[b] = (r if p is None else P[p] @ np.linalg.inv(M(body.rest[p], body.head[p])) @ r) @ M(basis[b][f], loc[f] if p is None else [0, 0, 0]); worst = max(worst, abs(P[b][:3, 3] - H[b]).max())
print('replayed with Blender bone rule, error', worst); assert worst < 1e-9
u = mv.retarget(clip, body, 852, 3); goal = np.array([u.points(f)[0]['Hips'] + [.22, -.27, .20] for f in range(30, 60)]); miss = u.pin_hand('Left', goal, 30)
d = [ln(u.points(30 + i)[0]['LeftHand'] - goal[i]) for i in range(5, 25)]; print('hand pin error', max(d), 'out of reach by', miss); assert max(d) < 1e-6
v = t.then(mv.retarget(clip, body, 4800, 2), 10); v.lock_feet(); print('joined', v.n, v.report()); assert v.n == 90 + 60 - 10; assert lengths(v) < 1e-6
jump = max(ln(v.hips[i] - v.hips[i - 1]) for i in range(1, v.n)); print('largest hip step cm', jump * 100)
try: mv.retarget(clip, body, 852, 3, hits=[(996, .5)]); raise SystemExit('stretch check failed')
except ValueError as err: print('refused, as it should:', err)
if len(sys.argv) > 4:                                            # a fall, then a get-up, then back on guard
    fall, up = mv.Clip(sys.argv[3]), mv.Clip(sys.argv[4]); j = mv.retarget(fall, body, 60, fall.n / fall.fps - .6).then(mv.retarget(up, body, 12, 12), 12).then(t, 12)
    print('comeback raw  ', {k: v for k, v in j.report().items() if k != 'planted'}); print('glitches fixed', j.despike()); j.lift_off_floor(); j.lock_feet(); r = j.report()
    print('comeback fixed', {k: v for k, v in r.items() if k != 'planted'}); assert r['sinks_into_floor_cm'] < 1 and r['foot_slide_cm_per_frame'] < .15 and lengths(j) < 1e-6
print('ALL PASSED')
