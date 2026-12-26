"""Recorded movement -> clean Blender poses. Needs only numpy. World axes: Z up, character faces -Y, metres."""
import numpy as np

C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)      # BVH (Y up, faces +Z) to Blender
SIDES, ln = ("Left", "Right"), np.linalg.norm
NEXT = {"Arm": "ForeArm", "ForeArm": "Hand", "Hand": "HandIndex1", "UpLeg": "Leg", "Leg": "Foot"}


def align(a, b):
    """Smallest rotation that takes direction a to direction b."""
    a, b = a / ln(a), b / ln(b); v, c = np.cross(a, b), a @ b
    if c < -.9999:
        x = np.cross(a, [1, 0, 0] if abs(a[0]) < .9 else [0, 1, 0]); x /= ln(x)
        return 2 * np.outer(x, x) - np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def turn(A, B, t):
    """Rotation t of the way from A to B."""
    R = A.T @ B; ang = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    if ang < 1e-6: return A
    if ang > 3.1: return A if t < .5 else B                    # near half a turn the axis is unreliable
    w = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * np.sin(ang))
    K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
    return A @ (np.eye(3) + np.sin(ang * t) * K + (1 - np.cos(ang * t)) * K @ K)


angle = lambda A, B: np.degrees(np.arccos(np.clip((np.trace(A.T @ B) - 1) / 2, -1, 1)))
ease = lambda t: t * t * (3 - 2 * t)


class Clip:
    """A BVH file. pos[bone] and rot[bone] hold every frame in Blender axes, still in the file's own units."""

    def __init__(self, path):
        head, data = open(path).read().replace("\r", "").split("MOTION", 1)
        self.names, self.parent, self.offset, chans, stack, cur = [], {}, {}, [], [], None
        for t in (l.split() for l in head.split("\n") if l.strip()):
            if t[0] in ("ROOT", "JOINT"): cur = t[1]; self.names.append(cur); self.parent[cur] = stack[-1] if stack else None
            elif t[0] == "End": cur = None
            elif t[0] == "{": stack.append(cur)
            elif t[0] == "}": stack.pop()
            elif t[0] == "OFFSET" and cur: self.offset[cur] = np.array(t[1:4], float)
            elif t[0] == "CHANNELS": chans += [(cur, c) for c in t[2:]]
        rows = [l for l in data.strip().split("\n") if l.strip()]
        self.fps = 1 / float(rows[1].split(":")[1]); D = np.array([l.split() for l in rows[2:]], float)
        self.n, self.pos, self.rot = len(D), {}, {}
        for n in self.names:
            R, T = np.repeat(np.eye(3)[None], self.n, 0), np.repeat(self.offset[n][None], self.n, 0)
            for i, (owner, c) in enumerate(chans):
                if owner != n: continue
                if c.endswith("position"):
                    if self.parent[n] is None: T[:, "XYZ".index(c[0])] = D[:, i]
                    continue
                a = np.radians(D[:, i]); k = "XYZ".index(c[0]); j, l = (k + 1) % 3, (k + 2) % 3
                M = np.zeros((self.n, 3, 3)); M[:, k, k] = 1; M[:, j, j] = M[:, l, l] = np.cos(a); M[:, l, j] = np.sin(a); M[:, j, l] = -np.sin(a)
                R = R @ M
            p = self.parent[n]
            self.pos[n] = T if p is None else self.pos[p] + np.einsum("nij,nj->ni", self.rot[p], T)
            self.rot[n] = R if p is None else self.rot[p] @ R
        for n in self.names:
            self.pos[n] = self.pos[n] @ C.T; self.rot[n] = C @ self.rot[n] @ C.T; self.offset[n] = C @ self.offset[n]

    def strikes(self, limb="Hand", top=10):
        """Frames where a hand or foot reaches out fast and stops: punches, kicks, throws, reaches. (score, frame, side)"""
        a, b, c = ("Arm", "ForeArm", "Hand") if limb == "Hand" else ("UpLeg", "Leg", "Foot"); out, w = [], int(self.fps * .1)
        for s in SIDES:
            e = ln(self.pos[s + c] - self.pos[s + a], axis=1) / (ln(self.offset[s + b]) + ln(self.offset[s + c]))
            for f in range(w, self.n - 2 * w):
                if e[f] > .85 and e[f] == e[f - w:f + w + 1].max() and e[f] - e[f - w] > .15: out.append((round(float(2 * e[f] - e[f - w] - e[f + 2 * w]), 3), f, s))
        return sorted(out, reverse=True)[:top]


class Body:
    """The target skeleton at rest. bones: name -> (head, tail, parent or None, 3x3 rest matrix)."""

    def __init__(self, bones):
        self.head = {b: np.array(v[0], float) for b, v in bones.items()}; self.tail = {b: np.array(v[1], float) for b, v in bones.items()}
        self.parent = {b: v[2] for b, v in bones.items()}; self.rest = {b: np.array(v[3], float) for b, v in bones.items()}; self.order = []
        while len(self.order) < len(bones): self.order += [b for b in bones if b not in self.order and (v := self.parent[b], v is None or v in self.order)[1]]
        self.root = self.order[0]
        self.leg = ln(self.head["LeftLeg"] - self.head["LeftUpLeg"]) + ln(self.head["LeftFoot"] - self.head["LeftLeg"])


class Take:
    """Movement on a Body. R[bone]: how far each bone has turned from rest, per frame. hips: root position, per frame."""

    # Half-thickness of the body in metres, so that a lying body rests on the floor instead of sinking into it.
    PAD = {"Hips": .10, "LowerBack": .10, "Spine": .11, "Spine1": .11, "Neck": .06, "Head": .09, "Leg": .05, "Arm": .06, "ForeArm": .04, "Hand": .025}

    def __init__(self, body, R, hips, fps):
        self.body, self.R, self.hips, self.fps, self.n = body, R, hips, fps, len(hips)
        self.floor = min(body.tail[s + "Foot"][2] for s in SIDES)

    def points(self, f):
        """World head and tail of every bone at frame f."""
        B, H, T = self.body, {}, {}
        for b in B.order:
            p = B.parent[b]; H[b] = self.hips[f] if p is None else H[p] + self.R[p][f] @ (B.head[b] - B.head[p])
            T[b] = H[b] + self.R[b][f] @ (B.tail[b] - B.head[b])
        return H, T

    def reach(self, f, a, b, c, target):
        """Two-bone IK. Bend a and b so that c's head lands on target, keeping the elbow or knee where it was pointing."""
        H, _ = self.points(f); A, K, E = H[a], H[b], H[c]; u, l = ln(K - A), ln(E - K); d = target - A
        r = np.clip(ln(d), abs(u - l) + 1e-4, (u + l) * .999); x = d / ln(d); y = (K - A) - x * ((K - A) @ x)
        if ln(y) < 1e-5: y = np.cross(x, [1, 0, 0])
        k = (u * u + r * r - l * l) / (2 * r); knee = A + x * k + y / ln(y) * np.sqrt(max(u * u - k * k, 0))
        self.R[a][f] = align(K - A, knee - A) @ self.R[a][f]; self.R[b][f] = align(E - K, A + x * r - knee) @ self.R[b][f]
        return float(ln(d) - r)                                  # above 0: out of reach by this many metres

    def pin_hand(self, side, path, start=0, fade=4):
        """Hold a hand on a moving point (guitar neck, rope, rail). path: one world position per frame. Returns worst miss."""
        n, worst = len(path), 0
        for i, p in enumerate(path):
            f = start + i; w = ease(min(1, (i + 1) / (fade + 1), (n - i) / (fade + 1))); h = self.points(f)[0][side + "Hand"]; keep = self.R[side + "Hand"][f].copy()
            worst = max(worst, self.reach(f, side + "Arm", side + "ForeArm", side + "Hand", h + (np.asarray(p) - h) * w)); self.R[side + "Hand"][f] = keep
        return worst

    def despike(self, jump=45, longest=8):
        """Remove tracking glitches: a bone that jumps away and comes back within a few frames. Returns what it fixed."""
        fixed = []
        for b, R in self.R.items():
            f = 1
            while f < self.n:
                if angle(R[f - 1], R[f]) > jump:
                    g = next((g for g in range(f + 1, min(self.n, f + longest + 1)) if angle(R[f - 1], R[g]) < jump), None)
                    if g:
                        for i in range(f, g): R[i] = turn(R[f - 1], R[g], (i - f + 1) / (g - f + 1))
                        fixed.append((b, f, g - 1)); f = g
                f += 1
        return fixed

    def sinking(self):
        """How far the body goes through the floor, per frame, in metres."""
        pad = {b: self.PAD.get(b, self.PAD.get(b.replace("Left", "").replace("Right", ""), 0)) for b in self.body.order}
        return np.array([max(0, max(self.floor + pad[b] - z[2] for b, z in self.points(f)[0].items())) for f in range(self.n)])

    def lift_off_floor(self, soft=4):
        """Raise the body just enough to rest on the floor. Use for falls, lying and get-ups, before lock_feet()."""
        d = np.pad(self.sinking(), 2 * soft, mode="edge"); top = np.array([d[max(0, i - soft):i + soft + 1].max() for i in range(len(d))])
        self.hips[:, 2] += np.convolve(top, np.ones(2 * soft + 1) / (2 * soft + 1), "same")[2 * soft:-2 * soft]

    def contacts(self, height=.035, speed=.35, least=.12):
        """Stretches where each foot is planted: low and slow for at least `least` seconds. side -> [(first, last), ...]"""
        out = {}
        for s in SIDES:
            t = np.array([self.points(f)[1][s + "Foot"] for f in range(self.n)]); v = ln(np.gradient(t, axis=0), axis=1) * self.fps
            on = (t[:, 2] < np.percentile(t[:, 2], 5) + height) & (v < speed); runs, a = [], None
            for f in range(self.n + 1):
                if f < self.n and on[f]: a = f if a is None else a
                elif a is not None:
                    if f - a >= least * self.fps: runs.append((a, f - 1))
                    a = None
            out[s] = runs
        return out

    def lock_feet(self, fade=3, passes=2):
        """Stop planted feet from skating. The second pass catches landings the first one uncovers."""
        for _ in range(passes): runs = self._lock(fade)
        return runs

    def _lock(self, fade):
        runs = self.contacts()
        for s, spans in runs.items():
            toe = np.array([self.points(f)[1][s + "Foot"] for f in range(self.n)]); shift = np.zeros((self.n, 3)); weight = np.zeros(self.n)
            for a, b in spans:
                spot = np.median(toe[a:b + 1], axis=0)
                for f in range(max(0, a - fade), min(self.n, b + fade + 1)):
                    w = ease(1 - max(a - f, f - b, 0) / (fade + 1)); ref = toe[min(max(f, a), b)]
                    if w > weight[f]: weight[f], shift[f] = w, (spot - ref) * w
            for f in np.nonzero(weight)[0]:
                keep = self.R[s + "Foot"][f].copy(); self.reach(f, s + "UpLeg", s + "Leg", s + "Foot", self.points(f)[0][s + "Foot"] + shift[f]); self.R[s + "Foot"][f] = keep
        return runs

    def then(self, other, overlap=10):
        """Play another take after this one, turned and moved to carry on from here, blended over `overlap` frames."""
        a, B = self.n - overlap, self.body; face = lambda R: np.arctan2(R[1, 0], R[0, 0]); q = face(self.R[B.root][a]) - face(other.R[B.root][0])
        Y = np.array([[np.cos(q), -np.sin(q), 0], [np.sin(q), np.cos(q), 0], [0, 0, 1]]); hips = (other.hips - other.hips[0] * [1, 1, 0]) @ Y.T + self.hips[a] * [1, 1, 0]
        w = [ease((i + 1) / (overlap + 1)) for i in range(overlap)]
        H = np.concatenate([self.hips[:a], [self.hips[a + i] * (1 - w[i]) + hips[i] * w[i] for i in range(overlap)], hips[overlap:]]); R = {}
        for b in B.order: o = Y @ other.R[b]; R[b] = np.concatenate([self.R[b][:a], [turn(self.R[b][a + i], o[i], w[i]) for i in range(overlap)], o[overlap:]])
        return Take(B, R, H, self.fps)

    def for_blender(self):
        """bone -> 3x3 pose rotations, and the root bone's locations, ready for pose_bone.matrix_basis."""
        B, out = self.body, {}
        for b in B.order:
            p, r = B.parent[b], B.rest[b]
            out[b] = [r.T @ self.R[b][f] @ r if p is None else (B.rest[p].T @ r).T @ (self.R[p][f] @ B.rest[p]).T @ self.R[b][f] @ r for f in range(self.n)]
        return out, [B.rest[B.root].T @ (h - B.head[B.root]) for h in self.hips]

    def report(self):
        """Numbers to check before rendering anything."""
        runs = self.contacts(); P = [self.points(f) for f in range(self.n)]; slide, snap = 0, (0, "", 0)
        for s, spans in runs.items():
            for a, b in spans:                                   # ignore 2 frames at each end, where the foot lands or lifts
                t = np.array([P[f][1][s + "Foot"] for f in range(a + 2, b - 1)])
                if len(t) > 1: slide = max(slide, ln(np.diff(t[:, :2], axis=0), axis=1).max())
        for b in self.body.order:
            for f in range(1, self.n): snap = max(snap, (angle(self.R[b][f - 1], self.R[b][f]), b, f))
        return {"foot_slide_cm_per_frame": round(float(slide) * 100, 2), "sinks_into_floor_cm": round(float(self.sinking().max()) * 100, 1), "fastest_turn": "%.0f deg in one frame, %s at frame %d" % snap, "planted": runs}


def retarget(clip, body, start, seconds, fps=30, hits=()):
    """Put part of a recording on a body. start: clip frame.
    hits: [(clip_frame, output_second), ...] stretches time so that each clip frame lands exactly on that second."""
    fix = {}
    for b in body.order:
        s = next((s for s in SIDES if b.startswith(s) and b[len(s):] in NEXT), None)
        fix[b] = align(body.tail[b] - body.head[b], clip.offset[s + NEXT[b[len(s):]]]) if s else np.eye(3)
    if start < 1: raise ValueError("Frame 0 of these recordings is a T-pose. Start later.")
    n = int(round(seconds * fps)); t = np.arange(n) / fps; keys = [(0.0, start)] + [(sec, f) for f, sec in hits]
    keys.append((seconds, keys[-1][1] + (seconds - keys[-1][0]) * clip.fps)); x, y = map(np.array, zip(*keys)); rate = np.diff(y) / np.diff(x) / clip.fps
    if rate.min() < .75 or rate.max() > 1.33: raise ValueError("Time stretched too far to look natural: %s. Pick another start or clip." % rate.round(2))
    src = np.round(np.interp(t, x, y)).astype(int)
    if src[-1] >= clip.n: raise ValueError("Recording ends at frame %d, needed %d" % (clip.n - 1, src[-1]))
    R = {}
    for b in body.order:                                         # fingers and thumbs are unreliable here, so they follow the hand
        R[b] = clip.rot[b][src] @ fix[b] if b in clip.rot and "Finger" not in b and "Thumb" not in b else R[body.parent[b]].copy()
    scale = body.leg / (ln(clip.offset["LeftLeg"]) + ln(clip.offset["LeftFoot"])); hips = (clip.pos[body.root][src] - clip.pos[body.root][src[0]] * [1, 1, 0]) * scale
    take = Take(body, R, hips, fps); up = [f for f in range(n) if hips[f][2] > .9 * hips[:, 2].max()] if hips[:, 2].max() - hips[:, 2].min() > .3 * body.leg else range(n)
    toes = [min(take.points(f)[1][s + "Foot"][2] for s in SIDES) for f in up]      # the floor is where the feet are while he stands
    take.hips[:, 2] += min(body.tail[s + "Foot"][2] for s in SIDES) - np.percentile(toes, 5); return take
