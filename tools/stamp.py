"""Adds a version to the style and script links, so browsers fetch them again after a change.

Run before every commit that changes style.css or focus.js: python tools/stamp.py
"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
for page in ROOT.glob("*.html"):
    old = page.read_text(encoding="utf-8")
    new = old
    for name in ("style.css", "focus.js"):
        text = (ROOT / name).read_text(encoding="utf-8")
        version = hashlib.sha256(text.encode()).hexdigest()[:8]
        new = re.sub(rf'"{re.escape(name)}(\?v=\w+)?"', f'"{name}?v={version}"', new)
    if new != old:
        page.write_text(new, encoding="utf-8", newline="\n")
        print("stamped", page.name)
