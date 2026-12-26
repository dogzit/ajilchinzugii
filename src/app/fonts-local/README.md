# The small font files

| File | From | Holds |
| --- | --- | --- |
| `onest-site.woff2` | Onest, weights 400–600 | the characters the site is written in |
| `literata-site.woff2` | Literata, weight 600 | the same characters |
| `manrope-tugrug.woff2` | Manrope | ₮ only, which Onest does not have |

All three are under the SIL Open Font License (`OFL.txt`).

A character outside the list still works: the browser fetches the matching
file of the full family (see `../fonts.ts`). To add one to the small files,
follow the note at the top of `scripts/make-site-fonts.sh` and run it.
