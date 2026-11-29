#!/usr/bin/env bash
#
# Build and deploy the site to Cloudflare Workers — the live site.
#
#   pnpm deploy:cf
#
# Why a script and not `opennextjs-cloudflare deploy`:
#
# 1. The build inlines NEXT_PUBLIC_* values. `.env.local` holds the local
#    development ones (localhost, a placeholder address), and a build picks
#    them up unless the shell already has the production values — which is
#    how a build pointing every canonical URL at localhost could ship. The
#    production values live in `.env.deploy` (ignored by git), and the build
#    refuses a localhost URL outright.
#
# 2. The stand-in impact figures (IMPACT_SAMPLE) are baked into prerendered
#    pages at build time. They reached the live domain once that way. This
#    script clears the variable for every build it makes.
#
# 3. OpenNext populates the R2 page cache through a temporary Worker, and on
#    this account that Worker times out on every object. The cache goes up
#    through the ordinary R2 API instead (scripts/upload-cf-cache.mjs), and
#    `OPEN_NEXT_DEPLOY=1` stops `wrangler deploy` handing back to OpenNext
#    and running the population step again.
#
# Secrets the running Worker reads (DATABASE_URL, PAYLOAD_SECRET, ...) are
# set with `wrangler secret put`, not here; see CLOUDFLARE_BUILD_SETUP.md.

set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env.deploy ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.deploy
  set +a
fi

: "${NEXT_PUBLIC_SITE_URL:?Set NEXT_PUBLIC_SITE_URL in .env.deploy to the live site URL}"
: "${NEXT_PUBLIC_CONTACT_EMAIL:?Set NEXT_PUBLIC_CONTACT_EMAIL in .env.deploy}"

case "$NEXT_PUBLIC_SITE_URL" in
  http://*|*localhost*|*127.0.0.1*)
    echo "Refusing to build: NEXT_PUBLIC_SITE_URL is $NEXT_PUBLIC_SITE_URL, not the live https URL." >&2
    exit 1
    ;;
esac

case "$NEXT_PUBLIC_CONTACT_EMAIL" in
  *example.org|*example.com)
    echo "Refusing to build: NEXT_PUBLIC_CONTACT_EMAIL is a placeholder." >&2
    exit 1
    ;;
esac

# Present but empty, so next build does not fill it in from .env.local.
export IMPACT_SAMPLE=
export BUILD_TARGET=cloudflare

CACHE_BUCKET="${CACHE_BUCKET:-ajilchinzugii-next-cache}"

echo "Building for $NEXT_PUBLIC_SITE_URL ..."
pnpm exec opennextjs-cloudflare build

echo "Uploading the page cache to R2 ($CACHE_BUCKET) ..."
node scripts/upload-cf-cache.mjs "$PWD" "$CACHE_BUCKET"

echo "Deploying the Worker ..."
OPEN_NEXT_DEPLOY=1 pnpm exec wrangler deploy
