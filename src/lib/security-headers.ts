/**
 * The response headers every page is served with.
 *
 * Kept here rather than inline in next.config.ts so the values can be read,
 * reasoned about and tested on their own.
 */

const plausibleHost = (
  process.env.NEXT_PUBLIC_PLAUSIBLE_HOST?.trim() || 'https://plausible.io'
).replace(/\/$/, '');

const r2PublicHost = process.env.R2_PUBLIC_URL?.trim()
  ? new URL(process.env.R2_PUBLIC_URL.trim()).origin
  : null;

/**
 * Cloudflare Web Analytics. Cloudflare adds this script to the HTML at the
 * edge, so it appears nowhere in this codebase. It sets no cookies, drops the
 * query string and fragment from the address it reports, and reports to
 * /cdn-cgi/rum on this origin, which `connect-src 'self'` already covers.
 */
const CLOUDFLARE_ANALYTICS = 'https://static.cloudflareinsights.com';

/**
 * What every page's policy starts from.
 *
 * `'unsafe-inline'` for scripts is a deliberate trade, not an oversight.
 * Next's App Router boots from inline scripts; the alternative is a per-request
 * nonce, which Next only supports by opting every page into dynamic rendering.
 * These pages are static text served from the edge — giving that up to tighten
 * a policy on a site with no user input, no forms and no third-party scripts
 * beyond cookieless analytics would cost far more than it buys.
 *
 * Everything that actually carries risk is closed: no framing, no plugins, no
 * other origins for scripts, connections or form posts.
 */
function basePolicy(): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // 'wasm-unsafe-eval' lets the contract rater's OCR compile its
    // WebAssembly (tesseract.js, served from this origin). It allows
    // WebAssembly only — not eval() of JavaScript.
    'script-src': ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", plausibleHost],
    // Tailwind ships a stylesheet; next/font writes an inline @font-face block.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', ...(r2PublicHost ? [r2PublicHost] : [])],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", plausibleHost],
    'media-src': ["'self'", ...(r2PublicHost ? [r2PublicHost] : [])],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    // The research paper page embeds its own PDF inline, served either from
    // this origin (Payload's proxy route) or the R2 public host.
    'frame-src': ["'self'", ...(r2PublicHost ? [r2PublicHost] : [])],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
  };

  return [
    ...Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`),
    'upgrade-insecure-requests',
  ].join('; ');
}

/**
 * Content Security Policy for the public site: the base plus Cloudflare's
 * visitor statistics. The admin and account pages start from the base, so
 * they do not load it.
 */
export function contentSecurityPolicy(): string {
  return basePolicy().replace("script-src 'self'", `script-src 'self' ${CLOUDFLARE_ANALYTICS}`);
}

/**
 * The admin panel needs a little more room: Payload's editor builds workers and
 * previews from blob: URLs, and uploads are read back as blobs. It is behind a
 * login and is never indexed.
 */
export function adminContentSecurityPolicy(): string {
  return basePolicy()
    .replace("script-src 'self'", "script-src 'self' blob:")
    .replace("connect-src 'self'", "connect-src 'self' blob: data:")
    .replace("frame-src 'self'", "frame-src 'self' blob:");
}

/**
 * Sign-in, sign-up and the account page: Clerk's own pages. Its Frontend
 * API and its scripts come through this origin (the /__clerk proxy), so the
 * only additions are Cloudflare Turnstile, which Clerk uses to keep bots out
 * of sign-up, and the host Clerk serves avatars from. No other page gets
 * these.
 */
const TURNSTILE = 'https://challenges.cloudflare.com';
export function accountContentSecurityPolicy(): string {
  return basePolicy()
    .replace("script-src 'self'", `script-src 'self' ${TURNSTILE}`)
    .replace("frame-src 'self'", `frame-src 'self' ${TURNSTILE}`)
    .replace("img-src 'self'", "img-src 'self' https://img.clerk.com");
}

const shared = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // No page on this site uses any of these.
  {
    key: 'Permissions-Policy',
    value: [
      'camera=()',
      'microphone=()',
      'geolocation=()',
      'payment=()',
      'usb=()',
      'interest-cohort=()',
    ].join(', '),
  },
  {
    key: 'Strict-Transport-Security',
    // Two years, subdomains included. `preload` is left off until the client
    // decides to submit the domain — it is hard to undo.
    value: 'max-age=63072000; includeSubDomains',
  },
  { key: 'X-Frame-Options', value: 'DENY' },
];

export const publicHeaders = [
  ...shared,
  { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
];

/**
 * Files served from Payload's own route (`/api/media/file/*`) — currently
 * just the research paper's PDF, embedded inline via an iframe. A file's own
 * response headers govern whether it can be framed at all, so it needs
 * `frame-ancestors 'self'` rather than the site-wide `'none'`: that header
 * is not about this site framing others, it is this *file* refusing to be
 * framed by anyone, including this site's own page.
 */
/**
 * A policy for the file itself, rather than the page's policy copied onto it.
 *
 * The page policy was being reused here, and it carries `object-src 'none'`
 * — which is right for a page and wrong for a PDF. Chrome renders an
 * embedded PDF through a plugin document gated on `object-src`, so `'none'`
 * left the research paper showing as a blank frame while the file itself
 * returned a perfectly good 200.
 *
 * Everything else is tightened rather than loosened: a stored file loads no
 * scripts, styles, fonts or connections of its own, so `default-src 'none'`
 * is the honest default and the few things it does need are named. The one
 * widening is `object-src`, and only to `'self'`.
 */
function mediaContentSecurityPolicy(): string {
  return [
    "default-src 'none'",
    // The PDF viewer. Without this the embedded paper is a blank frame.
    "object-src 'self'",
    // An image opened on its own is a document too.
    "img-src 'self' data: blob:",
    "media-src 'self'",
    // Not the site-wide 'none': this is the file declining to be framed,
    // including by this site's own research page, which embeds it.
    "frame-ancestors 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

export const mediaHeaders = [
  ...shared.filter((header) => header.key !== 'X-Frame-Options'),
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: mediaContentSecurityPolicy() },
];

export const adminHeaders = [
  ...shared.filter((header) => header.key !== 'X-Frame-Options'),
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: adminContentSecurityPolicy() },
  // Drafts and editor screens are never indexed.
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

export const accountHeaders = [
  ...shared,
  { key: 'Content-Security-Policy', value: accountContentSecurityPolicy() },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];
