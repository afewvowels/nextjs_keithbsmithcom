"""Bake Alice, Bob & Eve's brains into one self-contained page.
Usage: python build.py <numpy_cipher_agents/runs folder> <out index.html>

  python games-src/cipher/build.py ../numpy_cipher_agents/runs public/games/cipher/index.html

Two runs from numpy_cipher_agents (trained the way the 2016 Google Brain paper did, not with ML-Agents):
  cipher-01   a new key every round
  keyhold-01  each key kept for 8 rounds; its Eve also sees last round's lamps and message
Six snapshots of each (the same steps, so one Brain button covers both), from babbling to finished.
Each snapshot is three networks, Alice 8 -> 64 -> 64 -> 4, Bob 8 -> 64 -> 64 -> 4, Eve 4 (or 13) -> 64 -> 64 -> 16,
about 16,000 weights, stored as float16. The scores shown "on paper" are the trainer's, worked out over every
message and key; test.js works them out again from the baked weights to check the copy.
Check it with:  node games-src/cipher/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
runs, out = (pathlib.Path(a) for a in sys.argv[1:3])
RUNS = [("fresh", "cipher-01"), ("held", "keyhold-01")]
STEPS = [50, 286, 1635, 6994, 12508, 40000]
KEEP = ["bob_bits", "bob_exact", "eve_bits", "eve_exact", "eve_bits_same", "eve_exact_same", "eve_bits_new", "eve_exact_new"]


def flat(net):
    parts = []
    for L in net["layers"]:
        parts += [np.asarray(L["w"], np.float32), np.asarray(L["b"], np.float32)]
    return np.concatenate(parts)


data = {}
total = 0
for key, name in RUNS:
    d = json.loads((runs / name / "brains.json").read_text())
    by_step = {s["step"]: s for s in d["snapshots"]}
    missing = [s for s in STEPS if s not in by_step]
    assert not missing, f"{name}: no snapshots at steps {missing}"
    snaps = []
    for step in STEPS:
        s = by_step[step]
        eve_in = s["eve"]["layers"][0]["n_in"]
        assert s["alice"]["layers"][0]["n_in"] == 8 and s["eve"]["linear_out"], f"{name} {step}: unexpected shapes"
        w = np.concatenate([flat(s["alice"]), flat(s["bob"]), flat(s["eve"])]).astype(np.float16)
        total += w.size
        snaps.append({"step": step, "eve_in": eve_in, **{k: s[k] for k in KEEP if k in s},
                      "w": base64.b64encode(w.tobytes()).decode()})
    a = d.get("analysis", {})
    data[key] = {"run": name, "key_hold": d.get("key_hold", 1), "seed": d["seed"], "fresh_eve": d["fresh_eve"],
                 "best_eve_bits": a.get("best_eve_bits"), "best_eve_exact": a.get("best_eve_exact"),
                 "best_eve_held_bits": a.get("best_eve_held_bits"), "snapshots": snaps}

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core).replace("%%DATA%%", json.dumps(data, separators=(",", ":")))
assert "%%" not in html, "a placeholder was left in the template"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", total, "weights in", len(RUNS) * len(STEPS), "snapshots")
