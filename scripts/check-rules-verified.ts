/**
 * The lawyer gate.
 *
 * Every contract rule should carry `lawyer_verified: true`, and every CV rule
 * `staff_verified: true`. While any is false this script lists them, as a
 * note: the organisation chose (2026-12-13) to publish and index the raters
 * before the review is done, so a production build no longer fails here.
 * It still fails (exit 1) when RULES_GATE=strict is set explicitly.
 *
 * Run: pnpm check:rules
 *
 * Never set a flag to true to get past this. The flag records that a lawyer
 * (or, for CV rules, staff) checked the rule against its source.
 */
import { existsSync, readFileSync } from 'node:fs';

type Entry = { id: string; lawyer_verified?: boolean; staff_verified?: boolean };

const SETS = [
  { path: 'src/lib/rater/rules.generated.json', flag: 'lawyer_verified', who: 'lawyer' },
  { path: 'src/lib/cv/cv-rules.generated.json', flag: 'staff_verified', who: 'staff' },
] as const;

const unverified: string[] = [];
for (const { path, flag, who } of SETS) {
  if (!existsSync(path)) continue;
  const { rules } = JSON.parse(readFileSync(path, 'utf8')) as { rules: Entry[] };
  for (const rule of rules) if (rule[flag] !== true) unverified.push(`${rule.id} (${who})`);
}

const strict = process.env.RULES_GATE?.trim() === 'strict';

if (unverified.length === 0) {
  console.log('Rules gate: every rule is verified.');
  process.exit(0);
}

console.log(`\nRules gate: ${unverified.length} rule(s) not yet verified:\n  ${unverified.join('\n  ')}\n`);

if (strict) {
  console.error(
    'Хуульчаар хянагдаагүй дүрэмтэй хувилбарыг нийтэлж болохгүй.\n' +
      'A production build is not allowed while any rule is unverified.\n',
  );
  process.exit(1);
}

console.log('The review is not required to build, so this is a note, not a failure.\n');
