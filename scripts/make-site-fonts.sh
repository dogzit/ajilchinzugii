#!/usr/bin/env bash
#
# Rebuild onest-site.woff2 and literata-site.woff2 in src/app/fonts-local.
#
#   bash scripts/make-site-fonts.sh
#
# Needs python3 and network. The tools go into a temporary folder and their
# versions are pinned, so the files change only when Google's fonts do.
# To add characters, change TEXT and RANGE here and the two unicode-range
# lists in src/app/fonts.ts.

set -euo pipefail
OUT="$(cd "$(dirname "$0")/.." && pwd)/src/app/fonts-local"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
export SOURCE_DATE_EPOCH=1798243200 # 2026-12-26, for the date inside the files

python3 -m venv "$WORK/venv"
"$WORK/venv/bin/pip" install -q fonttools==4.60.1 brotli==1.1.0

"$WORK/venv/bin/python" - "$WORK" <<'PY'
import re, subprocess, sys
from urllib.parse import urlencode

work = sys.argv[1]
TEXT = (
    ''.join(map(chr, range(0x20, 0x7F)))
    + '\u00a0«»©·×°±÷§éÉ–—‘’‚“”„•…№'
    + ''.join(map(chr, range(0x410, 0x450)))
    + 'ЁёӨөҮүÖöÜü'
)
# Google Fonts answers with woff2 only when it recognises a current browser.
UA = (
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
    '(KHTML, like Gecko) Chrome/130.0 Safari/537.36'
)


def fetch(name, family, text):
    query = urlencode({'family': family, 'text': text})
    css = subprocess.run(
        ['curl', '-fsS', '-A', UA, 'https://fonts.googleapis.com/css2?' + query],
        check=True, capture_output=True, text=True,
    ).stdout
    url = re.search(r'https://fonts\.gstatic\.com/[^)]*', css).group(0)
    subprocess.run(['curl', '-fsS', '-o', f'{work}/{name}.woff2', url], check=True)


fetch('onest', 'Onest:wght@400..600', TEXT)
fetch('literata', 'Literata:wght@600', TEXT)
PY

RANGE='U+20-7E,U+A0,U+A7,U+A9,U+AB,U+B0-B1,U+B7,U+BB,U+C9,U+D6-D7,U+DC,U+E9,U+F6-F7,U+FC,U+401,U+410-44F,U+451,U+4AE-4AF,U+4E8-4E9,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2116'

# `tnum` has to stay: every figure on the site is set in tabular numerals.
"$WORK/venv/bin/fonttools" varLib.instancer -q "$WORK/onest.woff2" wght=400:600 -o "$WORK/onest.ttf"
"$WORK/venv/bin/pyftsubset" "$WORK/onest.ttf" --unicodes="$RANGE" \
  --layout-features=kern,mark,tnum,pnum --flavor=woff2 --output-file="$OUT/onest-site.woff2"
"$WORK/venv/bin/pyftsubset" "$WORK/literata.woff2" --unicodes="$RANGE" \
  --layout-features=kern,mark,liga,tnum,pnum --flavor=woff2 --output-file="$OUT/literata-site.woff2"
ls -l "$OUT"
