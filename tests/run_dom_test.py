#!/usr/bin/env python3
"""Run the ClubLedger UI (tests/dom.test.js) in QuickJS with a DOM harness.

Also checks that every element id app.js looks up exists in index.html,
then writes the .xlsx the UI produced so openpyxl can verify it.

Usage: python3 tests/run_dom_test.py
"""
import json
import os
import re
import sys

import quickjs

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "tests", "out")


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def html_ids(html):
    return set(re.findall(r'\bid="([^"]+)"', html))


def app_ids(js):
    return set(re.findall(r"\$\('([^']+)'\)", js)) | set(re.findall(r"getElementById\('([^']+)'\)", js))


def main():
    html = read("index.html")
    app = read("app.js")
    ids_in_html = html_ids(html)
    ids_in_app = app_ids(app)
    missing = sorted(ids_in_app - ids_in_html)
    if missing:
        print("MISSING IDS in index.html:", missing)
        return 2
    print("wiring: %d element ids looked up, all present in index.html" % len(ids_in_app))

    os.makedirs(OUT_DIR, exist_ok=True)

    ctx = quickjs.Context()
    ctx.eval("var globalThis = this;")
    ctx.add_callable("__log", lambda msg: print(msg, flush=True))
    ctx.eval("var console = { log: function (m) { __log(String(m)); } };")
    ctx.eval(read("tests/dom_shim.js"))
    ctx.eval("window.__dom.setCurButtons(['USD','EUR','GBP']);")

    def write_xlsx(path, hexstr):
        with open(path, "wb") as f:
            f.write(bytes.fromhex(hexstr))
        print("wrote", path, os.path.getsize(path), "bytes")

    ctx.add_callable("__writeXlsx", write_xlsx)

    ctx.eval("var __OUT_DIR__ = %r;" % OUT_DIR)
    ctx.eval(read("vendor/xlsx.full.min.js"))
    ctx.eval(read("app.js"))
    ctx.eval(read("tests/dom.test.js"))

    result = json.loads(ctx.eval("JSON.stringify(__DOM_RESULT__)"))
    print("\nQuickJS DOM: passed %d, failed %d" % (result["passed"], result["failed"]))
    for f in result["failures"]:
        print("  failed:", f)
    return 0 if result["failed"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
