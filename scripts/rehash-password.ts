/**
 * Converts one admin account's stored password to a format Workers can check.
 *
 *   pnpm admin:rehash:d1   # the live database (D1)
 *   pnpm admin:rehash      # Neon
 *
 * Why this exists: Payload's default is 600,000 PBKDF2 rounds, and the
 * Workers runtime refuses more than 100,000. An account whose password was
 * saved at 600,000 cannot sign in on the live site at all — every attempt,
 * right or wrong, fails with "This environment does not support the PBKDF2
 * iterations of this user's stored password hash".
 *
 * The config now asks for 100,000, and Payload re-saves a stored hash at the
 * configured count on the next successful sign-in. Node can still check a
 * 600,000-round hash, so signing in once here converts the account. It asks
 * for the address and the current password in the terminal; the password is
 * not echoed, not logged and not stored. A wrong password changes nothing
 * except Payload's own failed-attempt count.
 *
 * The other way out is "Forgot password" on the live site, once Cloudflare
 * Email Sending is set up (EMAIL_FROM): a reset hashes on Workers, at 100,000.
 */

import readline from 'node:readline';
import { getPayload } from 'payload';
import config from '../src/payload.config';

type Muted = readline.Interface & { _writeToOutput?: (text: string) => void };

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: Boolean(process.stdin.isTTY),
}) as Muted;

// Lines are read through the async iterator, which buffers them: with piped
// input every line arrives at once, and `rl.question` would drop the ones
// that land before their question is asked.
const lines = rl[Symbol.asyncIterator]();
const echo = rl._writeToOutput;

async function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);
  // What is typed is echoed through _writeToOutput; silence it for a password.
  if (hidden && process.stdin.isTTY) rl._writeToOutput = () => {};
  const { value } = await lines.next();
  if (hidden && process.stdin.isTTY) {
    rl._writeToOutput = echo;
    process.stdout.write('\n');
  }
  return typeof value === 'string' ? value : '';
}

const format = (hash: unknown) => {
  if (typeof hash !== 'string') return 'none';
  if (hash.startsWith('pbkdf2-sha256-100k-v1:'))
    return '100,000 rounds (works on Workers)';
  if (hash.startsWith('pbkdf2-sha256-v1:'))
    return '600,000 rounds (cannot sign in on Workers)';
  return 'legacy 25,000 rounds (works on Workers)';
};

// Connecting takes several seconds, and anything typed before the first
// prompt is echoed by the terminal and mixed into the wrong answer — a
// password typed early would show on screen. Say so before it starts.
console.log(
  '\nConnecting to the database. Wait for "Admin email" before typing anything.\n' +
    'Өгөгдлийн сантай холбогдож байна. «Admin email» гарч ирэхээс өмнө юу ч бүү бич.\n',
);
const payload = await getPayload({ config });
const database = process.env.DB_DRIVER?.trim() === 'd1' ? 'D1' : 'Neon';

const email = (await ask(`Admin email (${database}): `)).trim();
const password = await ask('Current password (not shown): ', true);
rl.close();

const stored = async () =>
  (await payload.db.findOne({
    collection: 'users',
    where: { email: { equals: email } },
  })) as { hash?: unknown } | null;

const before = await stored();
if (!before) {
  console.error(`No account with that address in ${database}.`);
  process.exit(1);
}
console.log(`Stored now: ${format(before.hash)}`);

try {
  await payload.login({ collection: 'users', data: { email, password } });
} catch (error) {
  console.error(`Sign-in failed: ${(error as Error).message}`);
  process.exit(1);
}

const after = await stored();
console.log(`Stored after signing in: ${format(after?.hash)}`);
process.exit(after && format(after.hash).includes('600,000') ? 1 : 0);
