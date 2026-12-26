import { Literata, Onest } from 'next/font/google';
import localFont from 'next/font/local';

// `next/font` requires literal option values, so the Cyrillic + Latin subsets
// are repeated per family rather than shared through a constant.

/**
 * Headings. A serif with real Cyrillic drawing — Ө and Ү included — set at
 * one weight, because a second weight buys nothing a size change cannot.
 */
export const literata = Literata({
  subsets: ['cyrillic', 'latin'],
  weight: ['600'],
  variable: '--font-literata',
  display: 'swap',
});

/**
 * Everything else: body copy, labels, navigation and figures.
 *
 * Figures used to be set in a monospace face for tabular numerals. Onest has
 * them too (`font-variant-numeric: tabular-nums`), so a column of numbers
 * still lines up without carrying a third family over the wire.
 */
export const onest = Onest({
  subsets: ['cyrillic', 'latin'],
  weight: ['400', '500', '600'],
  variable: '--font-onest',
  display: 'swap',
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

export const fontVariables = [literata.variable, onest.variable, tugrug.variable].join(' ');
