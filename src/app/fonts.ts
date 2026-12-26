import { Literata, Onest } from 'next/font/google';
import localFont from 'next/font/local';

/*
 * Two families, each in two layers.
 *
 * The first layer is one small file holding only the characters this site is
 * written in — basic Latin, Russian Cyrillic, Ө, Ү and the punctuation. It is
 * the only one preloaded: about 39 KB for both families, where Google's split
 * by alphabet cost a Mongolian page three files per family and 104 KB.
 *
 * The second layer is the full family from `next/font/google`. The browser
 * asks for a file of it only when a page holds a character the first layer
 * does not have, such as a name with an unusual accent.
 *
 * `next/font` requires literal option values, so the character list is
 * repeated per family rather than shared through a constant. The small files
 * come from scripts/make-site-fonts.sh; change the list in both places.
 */

/**
 * Headings. A serif with real Cyrillic drawing — Ө and Ү included — set at
 * one weight, because a second weight buys nothing a size change cannot.
 */
export const literataSite = localFont({
  src: './fonts-local/literata-site.woff2',
  weight: '600',
  variable: '--font-literata-site',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+20-7E, U+A0, U+A7, U+A9, U+AB, U+B0-B1, U+B7, U+BB, U+C9, U+D6-D7, U+DC, U+E9, U+F6-F7, U+FC, U+401, U+410-44F, U+451, U+4AE-4AF, U+4E8-4E9, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2116',
    },
  ],
});

export const literata = Literata({
  subsets: ['cyrillic', 'latin'],
  weight: ['600'],
  variable: '--font-literata',
  display: 'swap',
  preload: false,
});

/**
 * Everything else: body copy, labels, navigation and figures.
 *
 * Figures used to be set in a monospace face for tabular numerals. Onest has
 * them too (`font-variant-numeric: tabular-nums`), so a column of numbers
 * still lines up without carrying a third family over the wire.
 */
export const onestSite = localFont({
  src: './fonts-local/onest-site.woff2',
  weight: '400 600',
  variable: '--font-onest-site',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+20-7E, U+A0, U+A7, U+A9, U+AB, U+B0-B1, U+B7, U+BB, U+C9, U+D6-D7, U+DC, U+E9, U+F6-F7, U+FC, U+401, U+410-44F, U+451, U+4AE-4AF, U+4E8-4E9, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2116',
    },
  ],
});

export const onest = Onest({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500', '600'],
  variable: '--font-onest',
  display: 'swap',
  preload: false,
});

/**
 * One character: ₮. Onest has no drawing of it, but its Latin-extended file
 * claims the whole currency block, so a page showing a single ₮ fetched 28 KB,
 * found nothing in it, and fell back to a system font. This 1 KB file answers
 * for that code point first. Manrope is the closest match to Onest that has
 * one; licence in fonts-local/OFL.txt.
 */
export const tugrug = localFont({
  src: './fonts-local/manrope-tugrug.woff2',
  weight: '200 800',
  variable: '--font-tugrug',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+20AE' }],
});

export const fontVariables = [
  literataSite.variable,
  literata.variable,
  onestSite.variable,
  onest.variable,
  tugrug.variable,
].join(' ');
