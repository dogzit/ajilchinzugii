import { describe, expect, it } from 'vitest';
import { currentTeamSlug, formerSlugsOf } from '../../src/lib/team-slugs';
import { isSlug } from '../../src/lib/validators';

const formerSlugs = ['erdenebat', 'ariuntuguldur', 'zolbayar'];

describe('team pages that moved', () => {
  it.each(formerSlugs)('/team/%s leads to one valid address', (former) => {
    const current = currentTeamSlug(former);
    expect(current && isSlug(current)).toBe(true);
    // One hop only: a redirect to a redirect is a chain a crawler may drop.
    expect(currentTeamSlug(current as string)).toBeUndefined();
    expect(formerSlugsOf(current as string)).toContain(former);
  });

  it('knows nothing about any other address', () => {
    expect(currentTeamSlug('no-such-person')).toBeUndefined();
    expect(currentTeamSlug('constructor')).toBeUndefined();
    expect(formerSlugsOf('no-such-person')).toEqual([]);
  });
});
