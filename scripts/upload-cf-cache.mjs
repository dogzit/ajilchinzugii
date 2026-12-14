// Uploads .open-next/cache to the R2 incremental-cache bucket one object at a
// time, using OpenNext's own key format, because OpenNext's populate worker
// times out on this account. Mirrors getCacheAssets + computeCacheKey from
// @opennextjs/cloudflare 1.20.16.
//
// Usage: node scripts/upload-cf-cache.mjs <appDir> <bucket>   (called by deploy-cf.sh)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const [appDir, bucket] = process.argv.slice(2);
if (!appDir || !bucket) throw new Error('usage: upload-cf-cache.mjs <appDir> <bucket>');
const base = path.join(appDir, '.open-next', 'cache');

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const assets = walk(base).map((fullPath) => {
  const rel = path.relative(base, fullPath).split(path.sep).join('/');
  if (rel.startsWith('__fetch')) {
    const [, buildId, ...parts] = rel.split('/');
    return { fullPath, key: `/${parts.join('/')}`, buildId, type: 'fetch' };
  }
  if (!rel.endsWith('.cache')) throw new Error(`unexpected cache file: ${rel}`);
  const [buildId, ...parts] = rel.slice(0, -'.cache'.length).split('/');
  return { fullPath, key: `/${parts.join('/')}`, buildId, type: 'cache' };
});

// One dropped request used to abort the whole deploy after a full build.
// Each object is retried a few times, with a growing pause, before giving up.
const ATTEMPTS = 4;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function putWithRetry(args, label) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      execFileSync('pnpm', args, { cwd: appDir, stdio: ['ignore', 'ignore', 'inherit'] });
      return;
    } catch (error) {
      if (attempt >= ATTEMPTS) throw error;
      console.log(`  retrying ${label} (attempt ${attempt + 1} of ${ATTEMPTS})`);
      pause(2000 * attempt);
    }
  }
}

let done = 0;
for (const a of assets) {
  const hash = createHash('sha256').update(a.key).digest('hex');
  const objectKey = `incremental-cache/${a.buildId}/${hash}.${a.type}`.replace(
    /\/+/g,
    '/',
  );
  putWithRetry(
    [
      'exec',
      'wrangler',
      'r2',
      'object',
      'put',
      `${bucket}/${objectKey}`,
      '--file',
      a.fullPath,
      '--remote',
    ],
    a.key,
  );
  done += 1;
  console.log(`${done}/${assets.length} ${a.type} ${a.key}`);
}
console.log(`uploaded ${done} objects`);
