# Deploying to Cloudflare Workers

The build settings and environment variables for running this site on
Cloudflare Workers, and the mistakes that are easy to make.

This Worker is the live site: `ajilchinzugii.com` and `www` are its custom
domains. Vercel is no longer used; its project has been deleted.

---

## Why Workers and not Pages

A Cloudflare **Pages** project running `pnpm build` will fail, and that is not
a configuration problem. Pages builds plain `next build` output, and this app
is Payload CMS running inside Next.js: it needs a server runtime, an adapter,
and the bundler workarounds in `next.config.ts`. The working path is
**Workers + OpenNext**, which is what `pnpm build:cf` produces.

If you created a Pages project, delete it and create a Worker instead
(Workers → Create → Connect to Git).

---

## Build settings

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Build command | `pnpm build:cf` |
| Deploy command | `pnpm deploy:cf` — `scripts/deploy-cf.sh`, not `opennextjs-cloudflare deploy` (see below) |
| Build output directory | *(leave empty — the Worker is `.open-next/worker.js`, and `wrangler.jsonc` already points at the entry)* |
| Node version | 22 or newer |

`pnpm build:cf` is `BUILD_TARGET=cloudflare opennextjs-cloudflare build`. That
one variable is the only switch between the two targets: it swaps `sharp`
for a stub (a native binary cannot load in workerd) and makes media URLs
absolute so the image optimiser can fetch them. With it unset, the build is
the ordinary Node one, with the real `sharp`, which the tests and `pnpm dev`
use.

**Workers Paid is required.** Not for bundle size — 36.8 MB against a 64 MiB
limit — but for CPU: the free plan allows 10 ms per request, and rendering a
Payload-backed page will not fit in that.

---

## Variables

Set these with `wrangler`, which writes them as encrypted secrets:

```bash
pnpm exec wrangler secret put NEXT_PUBLIC_SITE_URL
```

Or all at once from a JSON file of `{"NAME": "value"}`:

```bash
pnpm exec wrangler secret bulk secrets.json
```

### Required — the build fails without them

`next.config.ts` now checks these together and fails once with the whole
list, rather than one failed build per variable.

| Variable | Why the build needs it |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | every canonical, hreflang, sitemap and OG URL is built from it |
| `PAYLOAD_SECRET` | Payload will not start, and the build renders CMS pages |
| `DATABASE_URL` | the research and team pages read their slugs from Postgres at build time |

### Required at runtime

| Variable | For |
| --- | --- |
| `DATABASE_URL_UNPOOLED` | migrations only (`pnpm migrate`), never the running site |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT` | media storage. Omit them and uploads fail; existing pages still render |
| `R2_PUBLIC_URL` | serves media straight from the bucket. Empty is fine — media then goes through Payload's own route |
| `NEXT_PUBLIC_CONTACT_EMAIL` | the address in the footer |
| `REVALIDATE_SECRET` | the manual revalidation endpoint |
| `CRON_SECRET` | the daily cron. Without it the scheduled handler logs and skips |
| `GOOGLE_SA_EMAIL`, `GOOGLE_SA_PRIVATE_KEY`, `IMPACT_SHEET_ID` | the impact figures. Without them the impact page shows its "no figures yet" state |
| `EMAIL_FROM`, `EMAIL_FROM_NAME` | admin password-reset mail through Cloudflare Email Sending (the `EMAIL` binding). Set only after the domain is onboarded to Email Sending; empty keeps it off |
| `RESEND_API_KEY`, `RESEND_FROM` | the alternative to `EMAIL_FROM`. **Not optional in practice** — `nodemailer` cannot open SMTP from a Worker, so without a Resend key "Forgot password" silently does nothing |

### Deliberately left unset on a test deployment

| Variable | What setting it would do |
| --- | --- |
| `SITE_CANONICAL_HOST` | redirect the workers.dev URL to the live domain, so you would be testing production without realising |
| `OLD_HOSTS` | the same, for old domains |
| `NEXT_PUBLIC_ALLOW_INDEXING` | let a search engine index the test URL |
| `DEPLOY_ENV` | mark this as the real production deployment |

---

## `DEPLOY_ENV`, and the trap it replaces

Indexing used to be gated on `VERCEL_ENV === 'production'`. No platform but
Vercel sets that, so on Workers the condition is never true and **the whole
site would have gone out `noindex` with `Disallow: /`** — silently, because
nothing about it looks like a failure.

`DEPLOY_ENV=production` is the platform-neutral replacement. `VERCEL_ENV` is
still honoured, though nothing runs on Vercel any more.

At cutover, indexing needs **both**:

```
DEPLOY_ENV=production
NEXT_PUBLIC_ALLOW_INDEXING=true
```

and `NEXT_PUBLIC_SITE_URL` pointing at the real domain. The launch guard
refuses the build if that URL is a platform host — `.workers.dev` included —
so you cannot open indexing on a test deployment by accident.

---

## Migrations

Migrations are **not** run by the Workers build. `drizzle-kit` is stubbed out
of the bundle, because a running site never generates schema.

The live database is D1. Apply a migration before deploying the code that
needs it:

```bash
pnpm migrate:d1          # src/migrations-d1 → the live D1
pnpm migrate:status:d1
```

`pnpm migrate` without the suffix still targets Neon, which is the rollback
until 2026-12-13 and no longer live. `.env.local` points at Neon, so local
development and the seed scripts no longer touch the live data.

---

## Deploying, and why not `opennextjs-cloudflare deploy`

`pnpm deploy:cf` runs `scripts/deploy-cf.sh`, which:

1. reads the build-time values from `.env.deploy` (ignored by git):
   `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`, and optionally
   `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`, `NEXT_PUBLIC_GSC_VERIFICATION`,
   `DEPLOY_ENV`, `NEXT_PUBLIC_ALLOW_INDEXING`. `.env.local` holds the
   development values (localhost), and the build would otherwise pick them
   up; the script refuses a localhost URL or a placeholder address;
2. clears `IMPACT_SAMPLE`, because stand-in figures baked into prerendered
   pages reached the live domain that way once;
3. uploads the R2 page cache through the ordinary R2 API, one object at a
   time (`scripts/upload-cf-cache.mjs`). OpenNext's own population step runs
   a temporary Worker that times out on every object on this account;
4. deploys with `OPEN_NEXT_DEPLOY=1 wrangler deploy`, so wrangler does not
   hand back to OpenNext and run the population step again.

Roll back with `pnpm exec wrangler deployments list` and
`pnpm exec wrangler rollback <version-id>`.

---

## Known gaps

- **D1 is live since 2026-11-29** (version 0a6cb328). Rollback to Neon is
  `pnpm exec wrangler rollback 9db40901-dcb9-45b2-a0b8-f1855297a303`, but
  anything written to D1 since would stay behind in D1. Neon, Hyperdrive and
  the `DATABASE_URL*` secrets can go after 2026-12-13.
- **Admin passwords stored at 600,000 rounds cannot sign in on Workers**,
  which allows at most 100,000. The config now hashes at 100,000; each
  existing account converts once with `pnpm admin:rehash:d1`, or by a reset.
- **Backups run nightly since 2026-11-29**: a D1 export to the
  `ajilchinzugii-backup` bucket (30 daily, 12 monthly), plus D1 Time Travel.
  The GitHub secret `CLOUDFLARE_API_TOKEN` is the broad local token; a token
  limited to D1 read would be safer.
- **Deploys are manual.** Nothing deploys on a push to `main`. Workers
  Builds (dashboard → the Worker → Settings → Builds) or a GitHub Actions job
  would need the `.env.deploy` values and a Cloudflare API token.
- **Password reset mail** goes through Cloudflare Email Sending from
  `noreply@ajilchinzugii.com` (domain onboarded 2026-11-29). Sending to any
  address needs Workers Paid; on Free only verified addresses receive it.

---

## Rollback

`pnpm exec wrangler rollback <version-id>` restores an earlier Worker
version. `DB_DRIVER` is a var, so it belongs to the version: rolling back to
a version from before 2026-11-29 also takes the site back to Neon. For data,
use D1 Time Travel (`docs/RESTORE.md`).

Vercel is gone, so pointing DNS back at it is no longer a way back.
