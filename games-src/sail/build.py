"""Copy the Sailboat exhibit in from jax_neat_sailboat_evolution.

The page is that repo's web/ folder: index.html (the 3D block of sea), sailcore.js (physics, senses and
the NEAT brain, checked against the Python training code by that repo's parity tests) and a
champions.json of evolved skippers (written there by export_web.py, or built by hand for a lineage).

  python games-src/sail/build.py ../jax_neat_sailboat_evolution public/games/sail
  python games-src/sail/build.py ../jax_neat_sailboat_evolution public/games/sail --champions path/to/champions.json
"""
import argparse
import json
import shutil
from pathlib import Path


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("repo", help="path to jax_neat_sailboat_evolution")
    ap.add_argument("out", help="output folder, e.g. public/games/sail")
    ap.add_argument("--champions", help="champions file to use (default: the repo's web/champions.json)")
    args = ap.parse_args()
    web, out = Path(args.repo) / "web", Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for name in ("index.html", "sailcore.js"):
        shutil.copyfile(web / name, out / name)
    champs = Path(args.champions) if args.champions else web / "champions.json"
    data = json.loads(champs.read_text())
    if not data.get("champions"):
        raise SystemExit(f"{champs} has no champions: export a run first (export_web.py)")
    (out / "champions.json").write_text(json.dumps(data, separators=(",", ":")))
    gens = [c["generation"] for c in data["champions"]]
    print(f"wrote {out}: index.html, sailcore.js, champions.json (generations {gens})")


if __name__ == "__main__":
    main()
