"""Inline the Beam Library's glow sprites into the demo page.
Usage: python build.py <WePlayBeamLib/graphics dir> <out index.html>"""
import base64, sys, pathlib
gfx, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
html = (pathlib.Path(__file__).parent / "src/template.html").read_text()
for name in ("soft", "core", "dot", "solid"):
    data = base64.b64encode((gfx / f"{name}.png").read_bytes()).decode()
    html = html.replace(f"%%{name.upper()}%%", "data:image/png;base64," + data)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html)
print(out, len(html.encode()), "bytes")
