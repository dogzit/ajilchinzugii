import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Data only, no schema change: the three people on the team page are listed
 * given name first, and their pages move to an address with the full name.
 * src/lib/team-slugs.ts redirects the old addresses.
 *
 * Each statement names the exact value it replaces, so a name or an address
 * already edited in /admin is left as the editor wrote it.
 */
const people = [
  {
    slug: { from: 'erdenebat', to: 'erdenebat-batbayar' },
    names: [
      { from: 'Батбаяр Эрдэнэбат', to: 'Эрдэнэбат Батбаяр' },
      { from: 'Batbayar Erdenebat', to: 'Erdenebat Batbayar' },
    ],
  },
  {
    slug: { from: 'ariuntuguldur', to: 'ariuntuguldur-khurelbaatar' },
    names: [
      { from: 'Хүрэлбаатар Ариунтөгөлдөр', to: 'Ариунтөгөлдөр Хүрэлбаатар' },
      { from: 'Khurelbaatar Ariuntuguldur', to: 'Ariuntuguldur Khurelbaatar' },
    ],
  },
  {
    slug: { from: 'zolbayar', to: 'zolbayar-bolor-erdene' },
    names: [
      { from: 'Болор-Эрдэнэ Золбаяр', to: 'Золбаяр Болор-Эрдэнэ' },
      { from: 'Bolor-Erdene Zolbayar', to: 'Zolbayar Bolor-Erdene' },
    ],
  },
]

export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const { slug, names } of people) {
    for (const name of names) {
      await db.run(sql`UPDATE \`team_locales\` SET \`name\` = ${name.to} WHERE \`name\` = ${name.from};`)
    }
    // `updated_at` is the date the sitemap gives a crawler for the page.
    await db.run(sql`UPDATE \`team\` SET \`slug\` = ${slug.to}, \`updated_at\` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE \`slug\` = ${slug.from};`)
  }
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  for (const { slug, names } of people) {
    for (const name of names) {
      await db.run(sql`UPDATE \`team_locales\` SET \`name\` = ${name.from} WHERE \`name\` = ${name.to};`)
    }
    await db.run(sql`UPDATE \`team\` SET \`slug\` = ${slug.from}, \`updated_at\` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE \`slug\` = ${slug.to};`)
  }
}
