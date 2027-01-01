#!/usr/bin/env python3
"""从 Noto Serif CJK SC 裁出界面用到的字，写成 css/fonts.css（base64，双击 index.html 也能用）。

改动界面文案后重新运行：python3 tools/build_fonts.py
需要 fontTools、brotli，以及系统里的 Noto Serif CJK。字体许可见 fonts/OFL.txt。
"""
import base64, io, pathlib, re, sys
from fontTools import subset
from fontTools.ttLib import TTCollection

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/opentype/noto")
FILES = ["index.html", *sorted(str(f.relative_to(ROOT)) for f in (ROOT / "js").rglob("*.js"))]

text = "".join((ROOT / f).read_text("utf8") for f in FILES)
text = re.sub(r"//[^\n]*|/\*.*?\*/|<!--.*?-->", "", text, flags=re.S)
chars = {c for c in text if ord(c) > 0x2000} | {chr(c) for c in range(0x20, 0x7F)}

css = ["/* 由 tools/build_fonts.py 生成。Noto Serif CJK SC 子集，SIL OFL 1.1，见 fonts/OFL.txt */"]
css.append("/* 收字：" + "".join(sorted(c for c in chars if ord(c) > 0x2000)) + " */")
for weight, name in ((400, "Regular"), (700, "Bold")):
    coll = TTCollection(SRC / f"NotoSerifCJK-{name}.ttc")
    font = next(f for f in coll.fonts if f["name"].getDebugName(1).startswith("Noto Serif CJK SC"))
    opt = subset.Options(flavor="woff2", layout_features=["vert", "vrt2", "kern", "palt"], hinting=False, desubroutinize=True, name_IDs=[0, 13, 14], notdef_outline=True)
    sub = subset.Subsetter(opt); sub.populate(unicodes=[ord(c) for c in chars]); sub.subset(font)
    missing = sorted(c for c in chars if ord(c) not in font.getBestCmap())
    buf = io.BytesIO(); font.flavor = "woff2"; font.save(buf)
    css.append(f'@font-face {{ font-family: "FeibaiSong"; font-weight: {weight}; font-display: block; src: url(data:font/woff2;base64,{base64.b64encode(buf.getvalue()).decode()}) format("woff2"); }}')
    print(name, len(chars), "字", len(buf.getvalue()) // 1024, "KB", "缺字:" + "".join(missing) if missing else "")
(ROOT / "css/fonts.css").write_text("\n".join(css) + "\n", "utf8")
