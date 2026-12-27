/**
 * Addresses team pages used to have, each with the one it has now.
 *
 * The pages moved from a given name alone to the full name, which is what
 * people type into a search engine. The old links are already out there, so
 * the page answers them with a permanent redirect. When a slug changes again,
 * add the old one here and point every earlier entry at the newest address.
 *
 * Free of framework imports, so the seed script and the unit tests can use it.
 */
const movedTeamSlugs: Readonly<Record<string, string>> = {
  erdenebat: 'erdenebat-batbayar',
  ariuntuguldur: 'ariuntuguldur-khurelbaatar',
  zolbayar: 'zolbayar-bolor-erdene',
};

/** Where a former address leads now, or undefined if it never moved. */
export function currentTeamSlug(slug: string): string | undefined {
  return Object.hasOwn(movedTeamSlugs, slug) ? movedTeamSlugs[slug] : undefined;
}

/** Every address that used to lead to this one. */
export function formerSlugsOf(slug: string): string[] {
  return Object.keys(movedTeamSlugs).filter((former) => movedTeamSlugs[former] === slug);
}
