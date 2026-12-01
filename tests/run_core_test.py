#!/usr/bin/env python3
"""Run tests/core.test.js in QuickJS (no Node needed).

Usage: python3 tests/run_core_test.py
Exit code 0 when every assertion passes.
"""
import json
import os
import sys

import quickjs

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def main():
    ctx = quickjs.Context()
    ctx.eval("var globalThis = this;")
    # QuickJS has no console: route it to Python so progress is visible.
    ctx.add_callable("__log", lambda msg: print(msg, flush=True))
    ctx.eval("var console = { log: function (m) { __log(String(m)); } };")
    ctx.eval(load("app.js"))
    ctx.eval(load("tests/core.test.js"))
    result = json.loads(ctx.eval("JSON.stringify(__RESULT__)"))
    print("\nQuickJS: passed %d, failed %d" % (result["passed"], result["failed"]))
    for f in result["failures"]:
        print("  failed:", f)
    return 0 if result["failed"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
