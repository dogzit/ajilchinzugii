# Байршуулах шалгах хуудас / Deploy checklist

Сайт Cloudflare Workers дээр ажиллаж байна. Шинэчлэл байршуулах, тохиргоо
солих алхмууд энд дарааллаараа бичигдсэн.

The site runs on Cloudflare Workers. This page lists, in order, how to deploy
a change and where each setting lives.

---

## Одоогийн байдал / Where this stands (2026-11-29)

Сайт **амьд**: <https://ajilchinzugii.com> — Cloudflare Worker `ajilchinzugii`.

| Хэсэг                            | Байдал                                                                |
| -------------------------------- | --------------------------------------------------------------------- |
| Сайт, домэйн (apex + www), HTTPS | Cloudflare Workers, `wrangler.jsonc`                                  |
| Өгөгдлийн сан                    | Cloudflare D1 (2026-11-29-нөөс). Neon нь 2026-12-13 хүртэл буцаах сан |
| Зураг, PDF                       | Cloudflare R2                                                         |
| Өдөр тутмын шинэчлэл (cron)      | Cloudflare cron, 22:00 UTC = Улаанбаатарын 06:00                      |
| Vercel                           | **Ашиглахаа больсон** — төсөл нь устсан                               |

**Дутуу үлдсэн** / still open:

- Хайлтын систем **хаалттай**: `DEPLOY_ENV`, `NEXT_PUBLIC_ALLOW_INDEXING`
  тавигдаагүй. Нээх эсэхийг байгууллага шийднэ (7.5-р хэсэг).
- Google Sheet холбогдоогүй — нөлөөллийн хуудас «тоо хараахан алга» төлөвтэй.
- Шөнийн нөөцлөлт (D1 → `ajilchinzugii-backup`) болон «Forgot password»
  и-мэйл (`noreply@ajilchinzugii.com`) 2026-11-29-нөөс ажиллаж байна.
- Search Console, Plausible.
- `main` руу push хийхэд **автоматаар deploy хийгддэггүй** — `pnpm deploy:cf`.

---

## 0. Урьдчилсан нөхцөл / Before you start

- [ ] GitHub репо танд байгаа: `github.com/dogzit/ajilchinzugii`
- [ ] Cloudflare данс: Worker, R2, Hyperdrive, домэйны DNS нэг дансанд
- [ ] Neon project-ийн холболтын хоёр мөр (pooled, direct)
- [ ] Cloudflare R2 дээр **хоёр** bucket: нэг нь зураг, нэг нь нөөц

---

## 1. Шинэчлэл байршуулах / Deploying a change

Нэг удаа: репоны үндсэн хавтаст `.env.deploy` файл үүсгэ. Энэ нь git-д
орохгүй. `NEXT_PUBLIC_*` утгууд build хийх үед кодод шигтгэгддэг тул энд
байх ёстой; Worker-ийн secret болгох нь хангалтгүй.

```bash
NEXT_PUBLIC_SITE_URL=https://<домэйн>
NEXT_PUBLIC_CONTACT_EMAIL=<байгууллагын и-мэйл>
# сонголт / optional:
# NEXT_PUBLIC_PLAUSIBLE_DOMAIN=<домэйн>
# NEXT_PUBLIC_GSC_VERIFICATION=...
# DEPLOY_ENV=production
# NEXT_PUBLIC_ALLOW_INDEXING=true
# SITE_CANONICAL_HOST=<домэйн>   # www → домэйн руу 301 / www → apex, permanently
```

Дараа нь:

```bash
pnpm exec wrangler login     # байгууллагын Cloudflare дансаар
pnpm deploy:cf
```

Скрипт build хийж, хуудсын кэшийг R2 руу хуулж, Worker-ийг байршуулна.
localhost хаяг эсвэл жишээ (`example.org`) и-мэйлтэй бол build-ийг зориуд
зогсооно. Жишээ тоо (`IMPACT_SAMPLE`) хэзээ ч build-д орохгүй.

The script builds, uploads the page cache to R2 and deploys the Worker. It
refuses a localhost URL or a placeholder address, and never lets the
stand-in impact figures into a build. Why it does not call
`opennextjs-cloudflare deploy` directly is written at the top of
`scripts/deploy-cf.sh`.

**Буцаах / Roll back:**

```bash
pnpm exec wrangler deployments list
pnpm exec wrangler rollback <version-id>
```

---

## 2. Нууц тохиргоо / Worker secrets

Ажиллаж буй сайтын нууц утгууд Worker-ийн **secret** болж хадгалагдана —
кодын санд хэзээ ч биш. Утга бүрийн тайлбар: `.env.example`. Бүрэн жагсаалт:
`CLOUDFLARE_BUILD_SETUP.md`.

```bash
pnpm exec wrangler secret list               # нэрс (утгыг харуулахгүй)
pnpm exec wrangler secret put PAYLOAD_SECRET  # нэг утга тавих/солих
```

| Хувьсагч                                                      | Утга                                        |
| ------------------------------------------------------------- | ------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`                                        | `https://<домэйн>` (зураасгүй төгсөнө)      |
| `NEXT_PUBLIC_CONTACT_EMAIL`                                   | байгууллагын и-мэйл                         |
| `PAYLOAD_SECRET`                                              | `openssl rand -hex 32`                      |
| `DATABASE_URL`                                                | Neon **pooled** (`-pooler`)                 |
| `DATABASE_URL_UNPOOLED`                                       | Neon **direct**                             |
| `R2_ACCOUNT_ID`, `R2_ENDPOINT`                                | Cloudflare R2                               |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`                    | R2 API token                                |
| `R2_BUCKET`                                                   | зургийн bucket                              |
| `R2_PUBLIC_URL`                                               | bucket-ийн нийтийн хаяг (байвал)            |
| `GOOGLE_SA_EMAIL`, `GOOGLE_SA_PRIVATE_KEY`, `IMPACT_SHEET_ID` | Google Sheets                               |
| `REVALIDATE_SECRET`                                           | `openssl rand -hex 24`                      |
| `CRON_SECRET`                                                 | `openssl rand -hex 24`                      |
| `EMAIL_FROM`                                                  | Email Sending-д бүртгэсэн домэйн дээрх хаяг |

> Worker нь Neon-д `wrangler.jsonc` дахь **Hyperdrive** холбоосоор
> холбогддог. Өгөгдлийн санг солих бол Hyperdrive-ийн холболтыг солино
> (`RESTORE.md`, 4-р хэсэг).

---

## 3. Өгөгдлийн сангийн migration

Build migration ажиллуулдаггүй. Амьд сан нь **D1**. Схем өөрчлөгдөх бүрт,
шинэ кодыг байршуулахаас **өмнө**, өөрийн компьютерээс:

```bash
pnpm install
pnpm migrate:d1                 # src/migrations-d1 → амьд D1
pnpm migrate:status:d1          # бүгд "Yes" байх ёстой
```

The live database is D1. Apply a migration with `pnpm migrate:d1` before
deploying the code that needs it.

`pnpm migrate` (D1-гүй) нь Neon-д ажиллана — Neon одоо амьд сан биш, зөвхөн
2026-12-13 хүртэл буцаах зорилгоор хадгалагдана.

### Админы нууц үг / Admin passwords

Workers 100 000-аас дээш PBKDF2 давталтыг зөвшөөрдөггүй. 600 000 давталтаар
хадгалагдсан нууц үгтэй данс амьд сайт дээр нэвтэрч чадахгүй. Нэг удаа
хөрвүүлнэ (нууц үг дэлгэцэнд гарахгүй):

```bash
pnpm admin:rehash:d1
```

An account whose password is stored at 600,000 rounds cannot sign in on
Workers; this signs in once from Node and re-saves it at 100,000.

---

## 4. Домэйн холбох

Домэйны DNS нь Worker-тэй **нэг** Cloudflare дансанд байх ёстой.

1. Cloudflare → **Workers & Pages** → `ajilchinzugii` → **Settings** →
   **Domains & Routes** → **Add** → **Custom domain** → `<домэйн>`
2. `www.<домэйн>`-г бас нэм
3. Cloudflare DNS бичлэг, HTTPS гэрчилгээг өөрөө үүсгэнэ — хэдэн минут хүлээ

**Шалгах:**

```bash
curl -I https://<домэйн>            # 200, HTTPS
curl -I http://<домэйн>             # 301 → https
curl -I https://www.<домэйн>        # 30x → каноник хост
curl -sI https://<домэйн> | grep -i strict-transport   # HSTS байх ёстой
```

---

## 5. Search Console

1. [search.google.com/search-console](https://search.google.com/search-console)
   → **Add property** → **URL prefix** → `https://<домэйн>`
2. Баталгаажуулах гурван арга. Аль нэгийг нь сонгоно:

   | Арга                      | Юу хийх вэ                                                                                                                                                |
   | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | **HTML file**             | Татсан `googleXXXX.html`-ийг `public/` дотор нэмж, деплой хийнэ. Файл `https://<домэйн>/googleXXXX.html` дээр үйлчлэгдэнэ. Нэг файл аль хэдийн репод бий. |
   | **HTML tag**              | `content="..."` доторх утгыг `.env.deploy` дээр `NEXT_PUBLIC_GSC_VERIFICATION` болгож тавиад `pnpm deploy:cf`                                             |
   | **DNS (Domain property)** | Хамгийн бүрэн: apex, www, http, https бүгдийг нэг дор батална. Домэйн нийлүүлэгч дээр TXT бичлэг нэмнэ                                                    |

3. **Эхлээд deploy хий**, дараа нь Search Console дээр **Verify** дар —
   файл ч, мета таг ч deploy болтол сайт дээр гарахгүй.
4. **Sitemaps** → `sitemap.xml` илгээ

> Баталгаажсаны дараа ч файлыг устгаж болохгүй: Google үе үе дахин шалгадаг.

---

## 6. Plausible

1. [plausible.io](https://plausible.io) → **Add website** → `<домэйн>`
2. `.env.deploy` → `NEXT_PUBLIC_PLAUSIBLE_DOMAIN=<домэйн>` → `pnpm deploy:cf`
3. Сайтаа нээгээд Plausible дээр зочлолт харагдаж байгааг шалга

> Cookie тавьдаггүй тул зөвшөөрлийн самбар хэрэггүй. PDF татах, гадагш гарах
> холбоос дарах нь автоматаар event болж бүртгэгдэнэ.

---

## 7. Шөнийн нөөцлөлт асаах

GitHub → репо → Settings → **Secrets and variables** → **Actions** → New
repository secret:

| Secret                                                 | Утга                       |
| ------------------------------------------------------ | -------------------------- |
| `DATABASE_URL_UNPOOLED`                                | Neon direct мөр            |
| `R2_ACCOUNT_ID`                                        | Cloudflare account id      |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`             | R2 API token               |
| `R2_BUCKET`                                            | зургийн bucket             |
| `R2_BACKUP_BUCKET`                                     | **нөөцийн тусдаа** bucket  |
| `BACKUP_ALERT_EMAIL`                                   | алдааны мэдэгдэл очих хаяг |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | мэдэгдэл илгээх шуудан     |

Дараа нь **Actions → Nightly backup → Run workflow** дарж гар аргаар нэг удаа
ажиллуулж шалга. Амжилттай бол:

```bash
aws s3 ls "s3://<нөөцийн-bucket>/db/daily/" --endpoint-url https://<account>.r2.cloudflarestorage.com
```

---

## 7.5. Build дээрх хоёр хамгаалалт

Индексжилтийг (`NEXT_PUBLIC_ALLOW_INDEXING=true`) асаасан үед build хоёр
шалгалтаар дамжина. Хоёулаа **build-ийг унагаадаг** тул буруу тохиргоо
сайт дээр гарахгүй:

| Шалгалт                         | Хаана                                                              | Юу барих вэ                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `scripts/launch-guard.ts`       | `next.config.ts` — ямар ч build командад ажиллана                  | `NEXT_PUBLIC_SITE_URL` нь `*.workers.dev`, `*.vercel.app`, localhost, эсвэл `SITE_CANONICAL_HOST`-оос зөрүүтэй байх |
| `scripts/check-placeholders.ts` | `prebuild` — иймд **Build Command заавал `pnpm build`** байх ёстой | Кодод болон CMS-д үлдсэн «ЖИШЭЭ…», `example.org`, TBD                                                               |

`pnpm deploy:cf` нь `opennextjs-cloudflare build`-ээр дамжин `pnpm build`-ийг
дууддаг тул хоёр дахь нь ажиллана (`next build` гэж шууд дуудвал `prebuild`
ажиллахгүй).

Build унавал логт яг юу буруу байгаа, хаана засахыг бичнэ.

---

## 8. Эцсийн шалгалт

- [ ] `https://<домэйн>` нээгдэж, HTTPS ногоон
- [ ] `https://<домэйн>/en` англи хувилбар руу очно
- [ ] Хэл сэлгэхэд **ижил хуудсан дээр** үлдэнэ
- [ ] `/admin` дээр нэвтэрч, нэг текст засаад хадгалсан
- [ ] Засвар сайт дээр харагдсан
- [ ] `/sitemap.xml`, `/robots.txt` нээгдэнэ
- [ ] `robots.txt` доторх `Host:` ба `Sitemap:` нь **жинхэнэ домэйн** (workers.dev биш)
- [ ] Хуудсын `<link rel="canonical">` нь redirect-гүй хаяг руу заана:
      `curl -sI "$(curl -s https://<домэйн>/mn | grep -o 'rel="canonical" href="[^"]*' | cut -d'"' -f3)"` → `200`
- [ ] Search Console баталгаажиж, sitemap «Success»
- [ ] Plausible дээр зочлолт бүртгэгдсэн
- [ ] Эхний шөнийн нөөц R2 дээр орсон
- [ ] Google Rich Results Test дээр алдаагүй:
      [search.google.com/test/rich-results](https://search.google.com/test/rich-results)

---

## 9. Дараа нь

- Google Sheet-ээ service account-тай хуваалцаж, тоо урсаж эхлэхийг шалга
- `docs/HANDOVER.md`-ийг агуулга оруулах хүнд уншуул
- `docs/audit.md` дотор **нээлттэй үлдсэн** нэг асуудал бий: client JS 177 KB
  (зорилт 100 KB). Шийдвэр гаргах хэрэгтэй — тэнд гурван хувилбар бичсэн.
