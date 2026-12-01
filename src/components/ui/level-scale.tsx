import type { Level } from '@/lib/rater/score';
import { scoreColor } from '@/lib/score-color';

export type LevelText = { label: string; definition: string };

/** Each level's colour: the score colour in the middle of its range, so the five run green to red. */
const LEVEL_SCORES = [100, 78, 57, 29, 1];

export const levelColor = (level: Level) => scoreColor(LEVEL_SCORES[level - 1]!);

/**
 * The result as one of five levels on a green-to-red scale, best first.
 *
 * No number: the reader gets the level's name and its one-line definition.
 * Every level is named under its colour, so colour is never the only signal,
 * and the current one is marked for screen readers with `aria-current`.
 */
export function LevelScale({ level, levels }: { level: Level; levels: Record<Level, LevelText> }) {
  const current = levels[level];
  return (
    <figure data-level={level}>
      {/* A list down the page on a phone, where five names do not fit side by side; a row from sm up. */}
      <ol className="grid gap-2.5 sm:grid-cols-5 sm:gap-1.5">
        {([1, 2, 3, 4, 5] as const).map((n) => {
          const text = levels[n];
          const on = n === level;
          return (
            <li key={text.label} aria-current={on ? 'step' : undefined} className="flex items-center gap-3 sm:grid sm:content-start sm:gap-2">
              <span
                aria-hidden="true"
                className={`block w-10 shrink-0 rounded-full sm:w-auto ${on ? 'outline-ink h-4 outline-2 outline-offset-2' : 'h-2.5 sm:mt-[3px]'}`}
                style={{ backgroundColor: levelColor(n) }}
              />
              <span className={`text-sm leading-tight sm:text-xs ${on ? 'text-ink font-semibold' : 'text-ink-muted'}`}>
                {text.label}
              </span>
            </li>
          );
        })}
      </ol>
      <figcaption className="mt-7 text-center">
        <p className="text-ink text-2xl font-semibold text-balance">{current.label}</p>
        <p className="text-ink-muted mt-2">{current.definition}</p>
      </figcaption>
    </figure>
  );
}
