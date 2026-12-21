"""Checks src/core.js against python_soccer_league's engine (soccer/game.py) and brain (soccer/brain.py).
Usage: python games-src/soccer-twos/parity.py <brain .pt> [decisions per game] [path to python_soccer_league]

Python plays one game per team size (1v1 to 5v5) and seed with a mix of players (the brain, the easy,
medium and hard scripted teams, random moves) and records every decision: the state, the observations,
everyone's choices. parity.js then loads each recorded state into core.js, looks, decides and plays the same
five physics steps, and says how often it lands where Python did. (It reloads Python's state at every
decision because the two languages' sin and cos can differ in the last bit, and a ball resting exactly at a
player's edge can then tip either way; from the same state the two must agree.)
Needs Python 3, NumPy, Node and python_soccer_league (default: beside this repo).
"""
import json, os, pathlib, subprocess, sys, tempfile

import numpy as np

here = pathlib.Path(__file__).parent
args = [a for a in sys.argv[1:]]
brain_path = args[0]
decisions = int(args[1]) if len(args) > 1 else 600
league = pathlib.Path(args[2] if len(args) > 2 else here.parent.parent.parent / "python_soccer_league").resolve()
sys.path.insert(0, str(league))
sys.path.insert(0, str(here))
import ptlite  # noqa: E402
from soccer import brain, game  # noqa: E402

ck = ptlite.load(brain_path)
p = {k[4:] if k.startswith("net.") else k: v for k, v in ck["model"].items() if k.startswith(("net.", "heads."))}
out = []
rng = np.random.default_rng(1)
for k in (1, 2, 3, 4, 5):
    for seed in (3, 11):
        a = game.Arena(1, k, seed=seed)
        recs = []
        for d in range(decisions):
            obs = a.flat_obs().copy()
            pre = {"ax": a.ax[0].tolist(), "ay": a.ay[0].tolist(), "ah": a.ah[0].tolist(), "avx": a.avx[0].tolist(),
                   "avy": a.avy[0].tolist(), "acool": a.acool[0].tolist(), "asprint": a.asprint[0].tolist(),
                   "acd": a.acd[0].tolist(), "ball": a.ball[0].tolist(), "steps": int(a.steps[0]), "idle": int(a.idle[0]),
                   "ist": a.ist[0].tolist(), "fst": a.fst[0].tolist(), "rng": int(a.rng[0])}
            with np.errstate(over="ignore"):
                br = brain.choose(brain.actor_logits(p, obs))
            aps = [a.autopilot(0, lv) for lv in (0, 1, 2)]
            act = br.copy()
            mode = (d // 40) % 4    # 4 s of each: brain vs hard, medium vs brain, random moves, easy vs hard
            if mode == 0:
                act[k:] = aps[2][k:]
            elif mode == 1:
                act[:k] = aps[1][:k]
            elif mode == 2:
                r = rng.integers(0, [3, 3, 3, 8, 2], size=(2 * k, 5))
                mask = rng.random(2 * k) < 0.5
                act[mask] = r[mask]
            else:
                act[:k] = aps[0][:k]
                act[k:] = aps[2][k:]
            a.step(act.reshape(1, 2 * k, 5))
            recs.append({"pre": pre, "obs": obs.tolist(), "brain": br.tolist(), "ap": [x.tolist() for x in aps],
                         "act": act.tolist(), "done": bool(a.dones[0]), "code": int(a.end_code[0]),
                         "ax": a.ax[0].tolist(), "ay": a.ay[0].tolist(), "ah": a.ah[0].tolist(),
                         "ball": a.ball[0].tolist(), "term_ball": a.term_ball[0].tolist()})
        out.append({"k": k, "seed": seed, "recs": recs})
tmp = pathlib.Path(tempfile.gettempdir()) / "soccer-parity.json"
tmp.write_text(json.dumps(out))
# the brain as float32, weights then biases, as build.py --f32 writes it
names = ["mate_enc.0", "mate_enc.2", "opp_enc.0", "opp_enc.2", "body.0", "body.2"]
w = [p[n + ".weight"] for n in names]
b = [p[n + ".bias"] for n in names]
o = 0
for n in game.BRANCHES:
    w.append(p["heads.weight"][o:o + n])
    b.append(p["heads.bias"][o:o + n])
    o += n
f32 = pathlib.Path(tempfile.gettempdir()) / "soccer-parity-brain.bin"
f32.write_bytes(np.concatenate([x.ravel() for x in w] + list(b)).astype("<f4").tobytes())
sys.exit(subprocess.call(["node", str(here / "parity.js"), str(here / "src" / "core.js"), str(tmp), str(f32)]))
