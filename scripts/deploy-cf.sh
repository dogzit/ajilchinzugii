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

# --preview uploads a version without deploying it: the live site keeps the
# version it has, and the new one answers only on its own preview URL.
# `wrangler versions deploy <id>` promotes it after it has been checked.
#
# Preview URLs are off in wrangler.jsonc, because a preview reads and writes
# the live database. Set "preview_urls": true for the test and back to false
# afterwards; the next deploy applies it, and so does the dashboard (the
# Worker → Settings → Domains & Routes → Preview URLs).
MODE=deploy
if [ "${1:-}" = "--preview" ]; then MODE=preview; fi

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

# The build reads the database too (generateStaticParams on the research and
# team pages), so it must use the one the Worker will: the DB_DRIVER var in
# wrangler.jsonc, never a value left over in the shell or .env.local.
DB_DRIVER="$(grep -oE '"DB_DRIVER"[[:space:]]*:[[:space:]]*"[^"]*"' wrangler.jsonc | sed -E 's/.*"([^"]*)"$/\1/' || true)"
export DB_DRIVER
echo "Database: ${DB_DRIVER:-postgres (Neon via Hyperdrive)}"

# On D1 the build reaches the binding through wrangler's platform proxy,
# which starts every binding in wrangler.jsonc and will not start Hyperdrive
# without a local connection string. Nothing on the D1 path uses Hyperdrive,
# so it gets an address that goes nowhere: a build that quietly read Neon
# instead would fail here rather than prerender the wrong data.
if [ "$DB_DRIVER" = d1 ]; then
  export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="${CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE:-postgresql://unused:unused@127.0.0.1:9/unused}"
fi

CACHE_BUCKET="${CACHE_BUCKET:-ajilchinzugii-next-cache}"

echo "Building for $NEXT_PUBLIC_SITE_URL ..."
pnpm exec opennextjs-cloudflare build

echo "Uploading the page cache to R2 ($CACHE_BUCKET) ..."
node scripts/upload-cf-cache.mjs "$PWD" "$CACHE_BUCKET"

if [ "$MODE" = preview ]; then
  echo "Uploading a version without deploying it ..."
  # Anything after --preview goes to wrangler, e.g. --var PAYLOAD_DEBUG:true
  OPEN_NEXT_DEPLOY=1 pnpm exec wrangler versions upload "${@:2}"
else
  echo "Deploying the Worker ..."
  OPEN_NEXT_DEPLOY=1 pnpm exec wrangler deploy
fi
