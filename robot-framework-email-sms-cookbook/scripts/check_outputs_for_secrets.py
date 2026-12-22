"""Fail if a secret appears in Robot Framework outputs before you upload them as CI artifacts.

    python scripts/check_outputs_for_secrets.py results/ --env MAILSLURP_API_KEY --env MAILSLURP_SMS_API_KEY

Reads output.xml as text and decodes log.html and report.html first: Robot Framework stores
longer messages in those files zlib-compressed and base64-encoded, so a plain grep can miss a
secret that is there. Prints only file names and counts, never the values it looks for.
"""
import argparse
import base64
import json
import os
import re
import sys
import zlib
from pathlib import Path

STRINGS = re.compile(r'window\.output\["strings"\] = window\.output\["strings"\]\.concat\((\[.*?\])\);', re.S)


def readable_text(path: Path) -> str:
    text = path.read_text(encoding="utf-8", errors="replace")
    if path.suffix != ".html":
        return text
    parts = [text]
    for block in STRINGS.findall(text):
        for item in json.loads(block.replace("\\x3c/", "</")):  # log.html writes "</" as "\\x3c/"
            if item.startswith("*"):
                parts.append(item[1:])
            elif item:
                parts.append(zlib.decompress(base64.b64decode(item)).decode("utf-8", errors="replace"))
    return "\n".join(parts)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("paths", nargs="+", type=Path)
    parser.add_argument("--env", action="append", default=[], help="name of an environment variable whose value must not appear")
    args = parser.parse_args()

    secrets = {name: os.environ.get(name, "") for name in args.env}
    secrets = {name: value for name, value in secrets.items() if len(value) >= 8}
    files = [p for path in args.paths for p in ([path] if path.is_file() else path.rglob("*")) if p.suffix in {".xml", ".html", ".txt", ".log"}]
    found = 0
    for file in files:
        text = readable_text(file)
        for name, value in secrets.items():
            count = text.count(value)
            if count:
                found += count
                print(f"{file}: the value of {name} appears {count} time(s)")
    print(f"Checked {len(files)} file(s) for {len(secrets)} secret(s): {'FOUND' if found else 'none found'}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
