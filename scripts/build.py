"""Build dist/verdant-studio.html: one self-contained page that works offline
(USB drive, Blackboard, any web server). Everything is inlined: fonts, jsPDF, data.

Bundles the scripts in src/ into one script scope: plants.js (plant library), render.js (symbols and rendering),
flora.js (plant drawings), house.js (buildings and roofs), objects.js (furniture, garden and other outdoor objects),
pro.js (professional tools), project.js (lot shapes and the project setup), starters.js (ready-made layouts), compare.js (the before and
after window), tour.js (the tutorial), tabs.js (several designs open at the same time) and app.js (the app).
Injects that plus data/core.json (base plan geometry) into src/template.html at the __APP__ and __CORE__ placeholders.

    python3 scripts/build.py
"""
import base64, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
def text(p):
    return p.read_text(encoding="utf-8")   # said outright: Python on Windows would read the files in another encoding
tpl = text(SRC / "template.html")
core = json.loads(text(ROOT / "data" / "core.json"))
parts = [text(SRC / f) for f in ("plants.js", "render.js", "flora.js", "house.js", "objects.js", "pro.js", "project.js", "starters.js", "compare.js", "tour.js", "tabs.js", "app.js")]
app = "(function () {\n'use strict';\n" + "\n".join(parts) + "\n})();"

VENDOR = SRC / "vendor"
def font(family, file, weight, style="normal"):
    b64 = base64.b64encode((VENDOR / file).read_bytes()).decode()
    return (f"@font-face{{font-family:'{family}';font-style:{style};font-weight:{weight};font-display:swap;"
            f"src:url(data:font/woff2;base64,{b64}) format('woff2')}}")
fonts = "\n".join([
    font("Oswald", "oswald-latin-wght-normal.woff2", "200 700"),
    font("Source Sans 3", "source-sans-3-latin-wght-normal.woff2", "200 900"),
    font("Source Sans 3", "source-sans-3-latin-wght-italic.woff2", "200 900", "italic"),
])
# people pass the finished file on without this folder, so it carries the license of its fonts (jsPDF has its own at the top of its script)
oswald, source = (text(VENDOR / f"LICENSE-{k}.txt").strip() for k in ("oswald", "source-sans-3"))
(first, terms), (second, same) = oswald.split("\n", 1), source.split("\n", 1)
assert terms == same, "the two font licenses are no longer the same text: write both into the page"
assert "--" + ">" not in terms
licenses = f"<!-- The fonts in this file, Oswald and Source Sans 3:\n{first}\n{second}\n{terms}\n-->"
jspdf = text(VENDOR / "jspdf.umd.min.js")
jspdf = jspdf.replace("//# sourceMappingURL=jspdf.umd.min.js.map", "").replace("</script", "<\\/script")

assert "__CORE__" in tpl and "__APP__" in tpl, "template placeholders missing"
assert "__FONTS__" in tpl and "__JSPDF__" in tpl and "__LICENSES__" in tpl, "vendor placeholders missing"
out = (tpl.replace("__LICENSES__", licenses).replace("__FONTS__", fonts).replace("__JSPDF__", jspdf)
          .replace("__CORE__", json.dumps(core)).replace("__APP__", app))
import re
assert not re.search(r'<link[^>]+href="https?:|<script[^>]+src="https?:', out), "external resource left in the page"
dist = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist"   # e2e_test.js looks whether the page in dist/ belongs to these sources
dist.mkdir(exist_ok=True)
(dist / "verdant-studio.html").write_bytes(out.encode("utf-8"))   # as bytes, so Windows keeps the line ends as they are
print(f"wrote {dist / 'verdant-studio.html'} ({len(out.encode('utf-8')):,} bytes)")
