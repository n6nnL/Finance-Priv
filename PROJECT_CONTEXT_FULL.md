# Санхүүгийн туслах систем — БҮРЭН CONTEXT (chat bot / шинэ agent-д зориулсан)

> **Юунд зориулсан бэ:** Энэ нэг файлыг шинэ чатад өгөхөд төслийн БҮХ зүйл — юу хийдэг,
> юугаар хийсэн, файл бүр юу хариуцдаг, өгөгдөл хаанаас хаашаа урсдаг, ямар шийдвэр
> яагаад ийм байдаг — ойлгомжтой болно.
>
> **⚠️ Нууц утга ЭНД БАЙХГҮЙ.** Зөвхөн орчны хувьсагчийн НЭР бичигдсэн. Бодит утгууд
> `.env`, `api/.env`, `credentials.json`, `deploy/.deploy.local.env` (бүгд gitignored).
>
> Баримт бэлдсэн: 2026-08-03, шинэчилсэн: 2026-08-12. Repo: `D:\Claude`, branch `main`.
> Богино хувилбар: [`FINANCE_PRIV_CONTEXT.md`](FINANCE_PRIV_CONTEXT.md) (архитектур+deploy төлөв).

---

## 1. Систем юу хийдэг вэ (нэг догол мөрөөр)

Голомт банк гүйлгээ бүр дээр и-мэйл мэдэгдэл илгээдэг. Энэ систем тэр и-мэйлийг
**Gmail IMAP IDLE**-ээр real-time сонсож, задлан (parse), ангилж, SQLite-д хадгалж,
вэб dashboard дээр график/тайлан болгон харуулдаг. Танигдаагүй мерчантыг хэрэглэгчээс
**Discord/Telegram bot-оор шууд асууж**, хариултыг нь "сурч" (learned override) дараагийн
удаа автоматаар ангилдаг. Хувийн хэрэглээнээс **олон хэрэглэгчийн (multi-tenant)**
бүтээгдэхүүн болж өргөжсөн.

Домейн: **`https://yourfinance.up.railway.app`** (Railway, 2026-12-03-аас).
Хуучин `https://golomt-fin.duckdns.org` (AWS EC2 + DuckDNS + Nginx) нь **rollback-ийн зам
болж үлдсэн** — AWS дээр pm2 зогссон, DuckDNS хөндөөгүй (§10.4).

---

## 2. Технологийн стек — юугаар хийсэн, ЯАГААД

| Давхарга | Технологи | Яагаад ийм сонголт |
|---|---|---|
| Runtime | **Node.js 24** (≥22.5 ЗААВАЛ) | `node:sqlite` built-in ашиглахын тулд |
| Өгөгдлийн сан | **`node:sqlite` (DatabaseSync)** | `better-sqlite3` native build шаарддаг (Python/VS Build Tools) — энэ машинд байхгүй. Built-in нь compile огт шаардахгүй. WAL горим |
| API | **Express 4** | Энгийн, factory pattern-д тохиромжтой |
| Валидаци | **zod 3** | Бүх ирж буй body/query schema-гаар шалгагдана |
| Auth | **jsonwebtoken** (access+refresh), **bcryptjs** | Cookie БИШ — mobile/bot-д хялбар |
| Google OAuth | **google-auth-library** (`OAuth2Client`) | Login / Calendar / Gmail 3 урсгал |
| IMAP | **imapflow** (IDLE) + **mailparser** (`simpleParser`) | Polling биш real-time push |
| HTML parse | **cheerio** | Голомтын и-мэйл HTML хүснэгт задлахад |
| Лог | **pino** + **pino-pretty** (listener); API/bot нь өөрийн жижиг JSON logger | Prod-д JSON, dev-д уншиж болохоор |
| Frontend | **Vite 5 + React 18 + Tailwind 3** | Build → `dashboard/dist`, API нь static serve хийнэ (нэг origin → CORS хэрэггүй) |
| Bot 1 | **discord.js 14** (embed + товч + modal) | Owner-т зориулсан |
| Bot 2 | **telegraf 4** (inline keyboard) | Бүх хэрэглэгчид |
| AI (сонголттой) | **Anthropic Messages API** (`claude-haiku-4-5`), prompt caching-тэй | Танигдаагүй мерчантад САНАЛ өгнө. Default OFF |
| Ханш | **open.er-api.com** (үнэгүй, key-гүй), 1 цагийн in-memory кэш | USD/EUR → MNT амьд ханш |
| Тест | **`node --test`** (built-in) | Гадны framework огт байхгүй |
| Process manager | **pm2** (`ecosystem.config.cjs`, 4 процесс) | autorestart, reboot-д авто. Railway-д `pm2-runtime` нь контейнерийн **PID 1** |
| Hosting | **Railway** — нэг service, Dockerfile build, `/data` volume | 2026-12-03-аас. AWS EC2 2026-12-09-д зогсох тул шилжсэн. TLS/домейн Railway-ээс автоматаар |
| Container | **`node:24-bookworm-slim`**, multi-stage ([`Dockerfile`](Dockerfile)) | Dashboard-ыг build stage-д build хийж, runtime-д зөвхөн prod dep → image жижиг |
| Reverse proxy | — (Railway edge) | Хуучин AWS дээр **Nginx** + certbot (:443 → 127.0.0.1:3000). Railway-д Nginx ХЭРЭГГҮЙ — edge шууд :3000 рүү |

**Онцлог:** гуравдагч талын пакет ХАМГИЙН БАГА. Rate limit, .env parser, logger, ops-alert,
crypto бүгд гараар бичигдсэн (`express-rate-limit`, `dotenv`, `winston` г.м. байхгүй).

---

## 3. Repo бүтэц — файл бүрийн үүрэг

```
D:\Claude\
├── src/          listener  — Gmail IMAP IDLE (15 файл, ~1,720 мөр)
├── api/          API       — Express + SQLite (39 файл, ~4,860 мөр)
├── dashboard/    frontend  — Vite/React/Tailwind (24 файл, ~3,100 мөр)
├── discord/      bot       — owner-only (6 файл, ~520 мөр)
├── telegram/     bot       — multi-tenant (9 файл, ~760 мөр)
├── config/       ДУНДЫН    — categories, currency, transactionActions, tokenCrypto, txfields, loadEnv
├── scripts/      нэг удаагийн/ops скрипт + verify скрипт
├── test/         listener-ийн parser/categorize тест
├── deploy/       runbook, nginx conf, duckdns скрипт жишээ
└── data/         SQLite файлууд (gitignored)
```

### 3.1 `config/` — хоёр талд дундын код (давхардал таслах)

| Файл | Үүрэг |
|---|---|
| `categories.js` | **★ Single source:** **12** ангиллын нэр, **ТОГТМОЛ id** + emoji + hex metadata (`CATEGORY_META`), keyword дүрэм, `matchByKeywords()`, `OLD_TO_NEW` mapping. **+ ДЭД АНГИЛАЛ (018):** `SUBCATEGORIES` (эцгийн id → эрэмбэлэгдсэн `{id,label}` жагсаалт) + `subcategoriesFor(categoryId)` / `subcategoriesForCategory(нэр\|id)` / **`subcategoryValid(category, subLabel)`** (★ ганц предикат, **FAIL-CLOSED**) / `subcategoryLabel(catId, subId)`. Дэд ангилалгүй ангилал → **хоосон массив** (хэвийн төлөв). Модуль ачаалахад таксономийн бүтэц шалгагдаж, эвдэрсэн бол throw. **+ ТОГТМОЛ ID (019):** `CATEGORY_META[c].id` (`dining`/`grocery`/`transport`/`income`/`transfer`/`subs`/`edu`/`leisure`/`apparel`/`other`) + `byId(id)` / `idFor(category)` (Map-аар, **массив руу ХЭЗЭЭ Ч индекслэхгүй**) + `listCategoriesWithIdFor(type)` (bot-д — `{category, id}` хос). Модуль ачаалахад id дутуу/давхардсан бол шууд throw. **+ ХАМААРАЛ (applicability):** `CATEGORY_APPLICABILITY` (ангилал → `['income']`/`['expense']`/хоёул), `isCategoryAllowedFor(category, type)` (★ ганц предикат, fail-open), `categoriesFor(type)`. Backend, listener, frontend ГУРВУУЛАА эндээс импортолно |
| `transactionActions.js` | **★ Single source (үйлдлийн капабилити):** гүйлгээн дээр ЯМАР үйлдэл боломжтой, ЯМАР талбар асуухыг тодорхойлно. `availableActions(txn)`, `detailFieldFor(txn)` (POS→`merchantPlace`/"Газрын нэр", бусад→`note`/"Шалтгаан"), `isPosTxn`, `isPendingTxn`, `findAction`, `APPLY_TO_ALL_CONFIRM` (баталгаажуулалтын ижил текст). Discord/Telegram/Dashboard ГУРВУУЛАА эндээс уншина — өнгө/байрлал/API дуудлага энд ОРОХГҮЙ |
| `currency.js` | **★ Single source (валютын модель, 022):** `CURRENCIES` (**MNT / USD / EUR**) + `CURRENCY_SYMBOL` (₮ / $ / €) + `DEFAULT_CURRENCY` (**MNT**), `isCurrency()` (fail-closed), `symbolFor()`, `rateFor(currency, rates)`, **`toMnt(amount, currency, rates)`** / **`fromMnt(mnt, currency, rates)`**, `normalizeSubscription()` / `normalizeSubscriptions()`. Дүн бүр ӨӨРИЙН эх валютаараа хадгалагдана — хөрвүүлэлт ЗӨВХӨН харуулах/тооцоолох агшинд. MNT нь дүнг **ХӨНДӨХГҮЙ** (ханш шаардахгүй); USD/EUR нь `rates.usdMnt`/`rates.eurMnt`-ээр үржинэ (₮ бүхэл болж бөөрөнхийлнө), `fromMnt` нь хуваана (бөөрөнхийлөхгүй). ⚠️ **Ханш дутуу/0/буруу эсвэл валют танихгүй → `null`, ХЭЗЭЭ Ч таамаглахгүй** (§13.5) — өмнө `usdToMnt(x, undefined)` нь `Math.round(x*0) = 0` гэсэн ХУДАЛ дүн гаргадаг байсан. `normalizeSubscription` нь ХУУЧИН `{name,day,amountUsd}` → ШИНЭ `{name,day,amount,currency}` (идемпотент). Backend, dashboard хоёул эндээс импортолно; `amount * rate` гэх мэт хатуу бичсэн үржүүлэл өөр ХААНА Ч байхгүй |
| `tokenCrypto.js` | AES-256-GCM `encryptToken/decryptToken/isEncrypted`. Формат `enc:v1:<iv>:<tag>:<ct>`. `TOKEN_ENC_KEY` (64 hex) |
| `txfields.js` | `detectIsPos(desc)` (BOM дүрэм), `isoDate(s, {anchored})`, **`isoInstant(v)`** (имэйлийн `Date:` → ISO UTC, буруу/байхгүй бол `null`), **`ubTimeLabel(iso)`** (ISO UTC → УБ `HH:mm`, Intl `Asia/Ulaanbaatar` + ICU-гүй үед UTC+8 fallback) — parser, API, Discord, dashboard бүгд ашиглана |
| `loadEnv.js` | Пакетгүй `.env` уншигч. Систем/pm2 env давамгайлна |

### 3.2 `src/` — listener (Gmail → parse → push)

| Файл | Үүрэг |
|---|---|
| `index.js` | Entry. `processEmail()` — илгээгч шүүх → идэмпотент шалгах → parse → categorize → DB insert → API push. Heartbeat, graceful shutdown, `seedOwnerFromEnv()`. **017:** `parsed.date` (имэйлийн `Date:` header) → `isoInstant()` → `emailReceivedAt` |
| `payload.js` | **017:** API push payload бүтээх **цэвэр** функц (`buildPushPayload`) — `index.js` нь import хийхэд listener асдаг тул гэрээг тусад нь тестлэх боломж өгнө |
| `imap-client.js` | `ImapListener` класс: XOAUTH2 холболт, IDLE, exponential-backoff reconnect, 50 мин тутам token refresh, catch-up (`lastSeenUid`), UIDVALIDITY өөрчлөлт зохицуулах. **Нэг instance = нэг хэрэглэгчийн inbox** |
| `accounts.js` | API-ийн DB-г **шууд** (SELECT/UPDATE л) уншиж холбогдсон Gmail дансуудыг жагсаана, token decrypt хийнэ. Миграц ХИЙХГҮЙ |
| `manager.js` | Reconcile loop: шинэ данс → асаах, салгагдсан → зогсоох, token солигдсон → restart. **Цэвэр логик** (env/config импортгүй → тестлэгдэнэ) |
| `parsers/golomt.js` | Голомтын **5 и-мэйл загварыг** задлана (EASYINFO, VERBOSE, CARD, FIRSTTXN, OTHER). Label-based extractor, HTML+plain хоёуланд |
| `categorize.js` | `config/categories.js`-ийн keyword дүрмийг дуудна |
| `push.js` | API руу POST + HMAC гарын үсэг + `Idempotency-Key` + retry (exponential backoff) |
| `db.js` | Listener-ийн ӨӨРИЙН SQLite (`data/listener.sqlite`): `state` (lastSeenUid, uidValidity — **per-user scoped**), боловсруулсан messageId, гүйлгээний статус (`parse_failed`/`push_failed`/`pushed`) |
| `balanceAlert.js` | Үлдэгдэл 5 удаа ДАРААЛЖ задрахгүй бол → и-мэйл загвар өөрчлөгдсөн байж магадгүй → ops alert |
| `ops-notify.js`, `logger.js` | Discord webhook alert (15 мин debounce, PII scrub), pino logger |
| `config.js` | Root `.env` унших + валидаци |

### 3.3 `api/` — Express API

| Файл | Үүрэг |
|---|---|
| `server.js` | Prod entry: config → db → app → listen. Seed admin, `sweepStalePending()` (12 цаг тутам), graceful shutdown |
| `app.js` | **`createApp(deps)` factory** — listen хийхгүй, тестүүд эндээс app авна. Route холболт, static serve, SPA fallback, 404/error handler |
| `db.js` (54KB) | Бүх SQL энд. `createDb()` → миграц (**18** үе шат, идемпотент) + ~50 функц |
| `config.js` | `api/.env` унших, `required()`/`optional()`/`num()`/`bool()` |
| `schema.js` | zod `TransactionSchema` + `normalizeBody()` (listener-ийн alias: `direction→type`, `accountTail→accountLast4`, `subject→raw`) |
| `classify.js` | **Ангиллын шийдвэрийн дараалал:** override → income → keyword → NULL+pending(+AI санал). **018:** таарсан override дээр `subcategory` байвал ХОЁУЛАНГ нь буцаана; бусад БҮХ салаа `subcategory: null` (keyword ХЭЗЭЭ Ч дэд ангилал оноохгүй) |
| `categorize.js` | `config/categories.js`-ийн wrapper |
| `ai.js` | Anthropic API дуудлага. System prompt `cache_control: ephemeral`. Танихгүй бол ЗААВАЛ `other/low` (буруу таамаглахаас сэргийлэх). Алдаа → throw, дуудагч catch хийж системийг зогсоохгүй |
| `fx.js` | open.er-api.com-оос USD/EUR→MNT, 1 цагийн кэш, унавал stale кэш буцаана |
| `budgetCycle.js` | Цалингийн цикл `[start, end)`. Anchor day амралтын өдөрт таарвал **ажлын өдөр рүү УХАРНА**. Frontend `budget.js`-тэй ИЖИЛ дүрэм |
| `balanceHistory.js` | Үлдэгдлийн түүх сэргээх **цэвэр функцууд**: `reconstructBalanceSeries` (anchor-оос ухрааж/урагшлуулж), `detectGaps` (>2 өдөр гүйлгээгүй = listener downtime сэжиг), `ubYmd` (**UTC+8 хатуу** — OS timezone-оос үл хамаарна) |
| `ops-notify.js` | Discord webhook + sustained-5xx илрүүлэлт (5 мин цонхонд 5 удаа) |
| `migrate.js`, `migrations/*.sql` | 001/002 SQL (sqlite + postgres хувилбар — postgres нь ирээдүйн боломж, одоо ашиглагдахгүй) |
| `auth/jwt.js` | `signAccess` (30м) / `signRefresh` (30х) / `signState` (OAuth CSRF, 10м) / `verify(token, expectedTyp)` |
| `auth/passwordHash.js` | bcryptjs wrapper |
| `auth/providers/google.js` | `LOGIN_SCOPES` / `CALENDAR_SCOPES` / `GMAIL_SCOPES`, `getAuthUrl`, `exchangeCode` |
| `auth/providers/local.js` | Email+password provider (default OFF) |
| `middleware/auth.js` | JWT **эсвэл** `X-API-Key` (machine → owner). timing-safe compare |
| `middleware/rateLimit.js` | In-memory fixed-window (key = apiKey+IP), default 120 хүсэлт/60сек |
| `routes/*.js` | 6 router — доор §5-д дэлгэрэнгүй |

### 3.4 `dashboard/` — React SPA

- **Entry:** `main.jsx` → `App.jsx`. 4 таб: **Бүртгэл / Шинжилгээ / Календарь / Шийдвэр**.
- Desktop: зүүн sidebar. Mobile: доод tab bar (`lg:hidden` / `hidden lg:flex`).
- Дизайн: cream/teal (`#F4EEE4` background, `#1F7A6B` brand), фонт Rubik (display) + Onest (body).
- Tailwind-ийн зэрэгцээ inline `style` ихээр ашигласан (App.jsx, BalanceHistory г.м).

| Component | Юу хийдэг |
|---|---|
| `Login.jsx` | Google-only sign-in. Callback-ийн `?error=` кодыг монгол мессеж болгоно |
| `Summary.jsx` | 3 карт: энэ сарын орлого / зарлага / **Үлдэгдэл** (`/api/balance` — сарын cashflow БИШ) |
| `Filters.jsx` | Хайлт, төрөл, олон ангилал, огнооны муж, дүнгийн муж |
| `TransactionTable.jsx` | Жагсаалт + хуудаслалт (50/хуудас) + мөр дээр дарахад **expand панель** (`RowPanel`): ангилал chip-үүд, талбар засах (POS→Газрын нэр / бусад→Шалтгаан — `transactionActions`-оос), `applyToAll` checkbox (**default OFF**, ангилал өөрчлөгдөөгүй үед disabled), optimistic update + алдаанд rollback. **Хасалтын тэмдэглэгээ** (016): `excluded_amount>0` мөрөнд teal badge — хэсэгчилсэн бол `↩ 55,000₮ буцаагдсан` + дүнгийн доор `цэвэр 35,000₮`, бүрэн бол `↩ Төсвөөс хасагдсан`. Мөрийн дүн **ҮРГЭЛЖ БҮТЭН** (үлдэгдэлд бүтнээрээ тоологдсон); тэмдэглэгээ нь ангиллын нийлбэр яагаад бага байгааг тайлбарлана. **017:** огнооны нүдэнд `title="Банкны мэдэгдэл ирсэн: 14:32"` (hover) + expand панелийн эхэнд `🕒 … 2026-08-05 · 14:32` (touch-д tooltip гардаггүй тул); `email_received_at` NULL бол **хоёулаа огт гарахгүй**, огноо хэвээр. **018:** `RowPanel`-ийн ангиллын chip-үүд мөрийн `row.type`-аар шүүгдэнэ (`isCategoryAllowedFor`) — зарлагад "Орлого", орлогод зарлагын ангилал ГАРАХГҮЙ |
| `PendingReview.jsx` | Ангилаагүй гүйлгээний шар banner + баталгаажуулах modal. Талбарын шошго `detailFieldFor()`-оос, `applyToAll` checkbox **default OFF**. **018:** ангиллын chip-үүд мөрийн `t.type`-аар шүүгдэнэ (`isCategoryAllowedFor`) — зарлагад "Орлого" ГАРАХГҮЙ; AI санал ч мөн шүүгдэнэ (боломжгүй саналыг ★-аар онцлохгүй) |
| `Analyze.jsx` | Сараар орлого/зарлага (1/3/12 сар), ангиллын задаргаа, `BalanceHistory`-г агуулна. **021 — «Мөнгө юунд урссан» картын ангиллын мөр бүр ACCORDION (READ-ONLY):** мөр дээр дарахад ЯГ ТЭР МӨРНИЙ ДООР тухайн сар+ангиллын гүйлгээнүүд газар дээрээ нээгдэнэ (`GET /analytics/by-category/transactions`, `lib/analytics.js`-ээр). Нэг зэрэг ЗӨВХӨН НЭГ нээлттэй; сарын dropdown солигдвол хаагдаж кэш ЦЭВЭРЛЭГДЭНЭ. Lazy — мөр **первый** удаа нээгдэхэд л татна, `month+category` түлхүүрээр кэшлэнэ. Мөрийн толгой нь `<button aria-expanded>`, эргэдэг chevron-той; өндрийн transition нь CSS `grid-template-rows: 0fr→1fr` (шинэ dependency БАЙХГҮЙ). 3 төлөв: skeleton / хоосон / алдаа («Дахин оролдох» товчтой). >20 мөр бол эхний 20 + «Бүгдийг харах (N)». ⚠️ Гүйлгээний дүн нь **ЦЭВЭР** (`amount − excluded_amount`) — `TransactionTable`-ийн ЭСРЭГ (тэр нь бүртгэл тул бүтэн дүн): энд жагсаалтын нийлбэр нь bar-д харагдах дүнтэй **ТААРАХ** ёстой, хасалттай мөрд `↩ X хасав · бүтэн Y` бүдэг мөр нэмэгдэнэ. Хөлд `N гүйлгээ · нийт дүн`. Donut/bar-ын стиль ХӨНДӨГДӨӨГҮЙ; 360px дээр `N×` нуугдаж ангиллын нэр үгийн заагаар мөр тасарна |
| `BalanceHistory.jsx` | Өдөр тутмын **үлдэгдлийн график** (7х/30х/3с/6с/1ж preset эсвэл custom муж), цэг дээр даран тухайн өдрийн гүйлгээний задаргаа |
| `DebtLedger.jsx` | **Өр төлбөрийн дэвтэр** — `Analyze.jsx`-ийн дотор (Календарь БИШ). Хоёр харагдац: «Үлдэгдэл» (хүн × валют бүрийн цэвэр өр — "Болд танд 30,000₮ өртэй") ба «Түүх» (бүх зээл/зээлүүлэлт/хаалт). Нэмэх форм (хэн/чиглэл/дүн/валют/огноо/тэмдэглэл + **холбох гүйлгээ сонгогч** + **«Энэ гүйлгээнээс тухайн хүний хэсэг»** талбар — 016, гүйлгээ сонгосон үед л гарна: default = бичлэгийн дүн, дээд хязгаар = гүйлгээний хасагдаагүй үлдэгдэл, «Ангилалд үлдэх таны зарлага» шууд харагдана, хэтэрвэл/валют зөрвөл Хадгалах товч түгждэг), хаах/нээх/устгах. Түүхийн мөрөнд `🔗 #id · 30,000₮ хасав`. EUR-ийг эх валютаар харуулж, ханш байвал `≈ ₮` нэмнэ. **Бүх арифметик `lib/debt.js`-д** |
| `Calendar.jsx` | Сарын хуанли: цалингийн өдөр, захиалга, хувийн event. `Planner`, `Settings`, `BudgetTracker`, `ManualSavings`-г агуулна. **022:** тэмдэглэгээний дүн нь ЭХ валютаар (`$3.99` / `€10` / `900,000₮`), MNT биш бол `· ≈ 14,276₮` нэмэгдэнэ (ханш дутуу бол ойролцоо утга ОГТ гарахгүй). `ManualSavings`-д `settings`-ээ дамжуулна (зөвхөн `eurMnt` fallback-д) |
| `Planner.jsx` | Циклийн төлөвлөгөө (цалин → захиалга → хуваарилалт → үлдэх). **022:** захиалгын мөр нэрийн хажууд ЭХ валютын дүнг (`Hetzner €10`), баруун талд `≈ 41,200₮` харуулна; **ханш тохируулаагүй бол `—` + «Ханш тохируулаагүй — хуваарилалтад ороогүй»** (өмнө нь чимээгүй `0₮` болж захиалга «үнэгүй» мэт харагддаг байсан). MNT захиалгад давхардал үүсгэхгүй (зөвхөн баруун талын ₮ дүн) |
| `BudgetTracker.jsx` | **Бодит зарцуулалт vs %-хуваарилалт** real-time. Bar ≥85% шар, >100% улаан. Debounced PUT. ⚠️ Валютын загварт **ХӨНДӨГДӨӨГҮЙ** — бодит гүйлгээ ба %-хуваарилалт ҮРГЭЛЖ ₮-ээр явдаг, захиалга энд ОРДОГГҮЙ |
| `ManualSavings.jsx` | Гар бүртгэлийн хөрөнгө (бэлэн мөнгө/EUR). **EUR-ийг эх валютаараа хадгална**, дэлгэц дээр амьд ханшаар хөрвүүлнэ. **022:** hero карт нийт дүнг **ХОЁР хэлбэрээр** — ₮ нь үндсэн тоо, ЯГ ТЭР дүн €-гээр хажууд нь (`fromMnt`). Ханшийн дараалал: `/api/fx-rates`-ийн **амьд** → (унавал) **тохиргооны `eurMnt`** → аль нь ч байхгүй бол хөрвүүлэлт ОГТ ХИЙХГҮЙ; аль ханш хэрэглэснийг доор жижиг мөрөөр бичнэ («Өнөөдрийн ханшаар …» / «Сүүлд татсан …» / «Тохиргооны ханшаар … (амьд ханш татагдсангүй)»). **Backend ХЭЗЭЭ Ч хөрвүүлдэггүй** (`balance` нь `{mnt, eur}` тусдаа). ★ **Bug fix:** хуучин «үүнээс €100» мөр нь `Math.abs`-аар ТЭМДГИЙГ гээж, цэвэр EUR үлдэгдэл СӨРӨГ байхад эерэг мэт харуулдаг байв → тэмдэг хадгалсан задаргаа `Төгрөгөөр: 4,915,000₮ · Еврогоор: −€100` (`moneySigned`) |
| `Settings.jsx` | Цалин, payday, ханш, захиалга, хуваарилалт + **Gmail / Calendar / Telegram холболтын 3 тусдаа хэсэг**. **022:** захиалгын мөр бүрт **валютын select** (₮ MNT / $ USD / € EUR), шинэ мөрний default **MNT**; багана тус бүр шошготой (sm+ дээр нэг толгой мөр, мобайлд мөр бүрийн дотор); MNT биш мөрд `≈ X₮ (тохиргооны ханшаар)` бүдэг мөр. 360px дээр 2 багана болж цэвэр stack болно |
| `Insights.jsx` | "Удахгүй" placeholder (ухаалаг төсөв, урсгалын таамаг, хэмнэх зөвлөгөө) |

| lib | Юу хийдэг |
|---|---|
| `api.js` | JWT client. Бүх дуудалт relative `/api/...`. 401 → refresh-ээр нэг удаа автомат дахин оролдоно. `consumeAuthFragment()` (Google callback-ийн `#token`). `patchCategory` / `updateFields` (тэмдэглэл+газрын нэр) / `updateNote` (back-compat) |
| `analytics.js` | **021** — Шинжилгээний **lazy drill-down** дуудалт: `byCategoryTransactions(month, category)`. READ-ONLY (POST/PATCH ОГТ байхгүй). ⚠️ `api.js`-ийн `req()` экспортлогдоогүй тул энд нимгэн authed `fetch`; **refresh-ийн логикийг ХУУЛААГҮЙ** — 401 гарвал `api.byCategory()`-г дайруулж refresh-ийг ТҮҮГЭЭР хийлгээд НЭГ л удаа дахин оролдоно (§13.9) |
| `budget.js` | Огноо/циклийн **цэвэр логик** (React-гүй, тестлэгдсэн). Санхүүгийн дүн ХАТУУ БИЧИГДЭХГҮЙ — settings-ээс дамжина. **022:** `usdToMnt()` УСТСАН (давхардсан хөрвүүлэлт) → `config/currency.js`-ийн `toMnt()`. Захиалгын marker нь `{amount, currency, amountMnt}` гурвууланг авч явна; `subscriptionMarkers`/`cycleSubscriptions` нь `normalizeSubscriptions()`-ээр хуучин хэлбэрийг ч уншина |
| `debt.js` | Өрийн **цэвэр логик** (React-гүй, тестлэгдсэн; **022:** `eurToMntDisplay` нь одоо `toMnt(amount,'EUR',{eurMnt})`-ийн нимгэн wrapper — гэрээ нь ӨӨРЧЛӨГДӨӨГҮЙ): `netBalances()` (хүн × валют — ⚠️ MNT ба EUR ХЭЗЭЭ Ч хооронд цэвэрших ЁСГҮЙ), `groupByCounterparty`, `totalsByCurrency`, `eurToMntDisplay` (ханшгүй бол **null**, хуурамч тоо гаргахгүй), `balancePhrase` (монгол өгүүлбэрийн бүтэц). **016:** `effectiveShare(entry)` (`exclusionShare ?? amount`), `remainingExcludable(txn)` (`amount − excluded_amount`, сөрөг болохгүй), `exclusionMarker(txn)` (`null` / `{full, excluded, net}`) |
| `format.js` | `money()`, `catLabel/catEmoji/catHex`, `displayDesc()`, **дүнг нуух горим** (`applyAmountsMasked`, localStorage), **017:** `txnTimeLabel(row)` / `txnTimeTitle(row)` (`email_received_at` → УБ `HH:mm`; NULL бол `null`/`undefined` → tooltip огт нэмэгдэхгүй). **022: `money(n, currency)` нь ВАЛЮТ МЭДДЭГ** — хоёр дахь аргумент дутуу бол ҮРГЭЛЖ MNT (хуучин бүх дуудлага ӨӨРЧЛӨГДӨӨГҮЙ); `money(3.99,'USD')` → `$3.99`, `money(1146,'EUR')` → `€1,146` (MNT нь тэмдгээ ХОЙНО, бусад нь ӨМНӨ). `moneySigned(n, cur)` нь тэмдгийг ХАДГАЛНА (`−€100`). Тэмдэг нь `config/currency.js`-ээс — компонент дотор inline `$`/`€` бичихийг ХОРИГЛОНО. Нуух горим хоёуланд нь үйлчилнэ (`*****₮` / `€*****`, тэмдэг ч гарахгүй). `eurFmt()` нь ХУУЧИН (зөвхөн `Insights.jsx` ашиглана) |

### 3.5 `scripts/` — нэг удаагийн ба ops

| Скрипт | Үүрэг |
|---|---|
| `get-token.js` | Gmail refresh_token авах (localhost callback сервер + consent URL) |
| `collect-descriptions.js` | Бүх хуучин и-мэйлийг уншиж `transactions-export.json` + `descriptions-summary.csv` гаргана |
| `reparse.js` | Засагдсан parser-аар хуучин и-мэйлийг дахин задлаж NULL талбар нөхнө (`manually_edited=1` мөрийг ХӨНДӨХГҮЙ) |
| `recategorize.js`, `migrate-categories.js` | Хуучин англи ангилал → канон монгол нэр (идемпотент) |
| `repush.js` | `push_failed` гүйлгээг дахин илгээх (cron-д тавьж болно) |
| `backfill-overrides.js` | Сурсан override-ийн `friendly_name`/`default_note`/`category`-г ХУУЧИН гүйлгээнд буцаан хэрэглэнэ (ops, дахин ажиллуулж болно). Таарал нь `classify.js`-тэй ЯГ ИЖИЛ (`normalizeMerchant` + substring, `created_at DESC`-ийн эхний таарал), POS→`merchant_place` / бусад→`note` нь `config/transactionActions.js`-ээс. **Default = dry-run**, бичихэд `--apply` (BEGIN…COMMIT/ROLLBACK), `--user <id>`, `--db <зам>`. `manually_edited=1` мөрийг ХӨНДӨХГҮЙ, туг ч тавихгүй |
| `travel-candidates.dryrun.mjs` | **«Аялал жуулчлал»-ын нэр дэвшигчийн ЗӨВХӨН УНШИХ тайлан.** DB-г **`readOnly: true`**-ээр нээнэ; readOnly унавал **бичих эрхээр нээх fallback БАЙХГҮЙ** → `exit 1` (энэ нь `backfill-overrides.js`-ээс ЗОРИУД ялгаатай). DB зам ЗӨВХӨН env-ээс (`API_DB_PATH` / `DB_PATH`) — кодод хатуу зам БАЙХГҮЙ. **`--user <id>` ЗААВАЛ**, бүх query per-user. `amount` ОГТ уншихгүй (§16). 45 хэв маяг (MIAT/HUNNU/AERO MONGOLIA/AIRPORT/AGODA/BOOKING.COM/AIRBNB/TRIP.COM/HOTEL/ЗОЧИД БУУДАЛ/RESORT/УБТЗ/RAILWAY/АВТОВОКЗАЛ…) нь **ЗӨВХӨН энэ скрипт дотор** — `config/`-д ОРООГҮЙ, ангиллын дүрэм БИШ. `has_override` нь `classify.js`-ийн ЯГ ижил таарлаар. Гаралт: консол дүгнэлт (одоогийн ангиллаар / хэв маягаар / `manually_edited` / override-оор хучигдсан) + CSV `data/travel-candidates.<userId>.csv` (gitignored, ДҮНГҮЙ). **ТЭГ БИЧИЛТ** — `test/travelDryrun.test.js` нь fixture DB дээр мөрийн JSON ба файлын SHA-256-аар нотолно |
| `backup.sh` | Хоёр SQLite-ийн өдөр тутмын backup (VPS) |
| `*.verify.mjs` (5) | Жинхэнэ `createApp` + `:memory:` DB дээр end-to-end шалгалт (Discord flow, budget, analytics, ops-notify) |

---

## 4. Өгөгдлийн урсгал (end-to-end)

```
Голомт банк  ──и-мэйл──►  Хэрэглэгчийн Gmail
                              │  IMAP IDLE (XOAUTH2, per-user)
                              ▼
                        src/imap-client.js
                              │ simpleParser
                              ▼
                     src/index.js processEmail()
        ┌──────────────┴──────────────┐
        │ 1. Илгээгч = alert@golomtbank.com мөн үү?
        │ 2. messageId аль хэдийн боловсруулсан уу? (идэмпотент)
        │ 3. parsers/golomt.js → {amount, date, desc, type, isPos, balance, last4}
        │ 4. categorize (keyword)
        │ 5. listener DB-д insert (status='push_failed' түр)
        └──────────────┬──────────────┘
                       │ POST /api/transactions
                       │ (X-API-Key + HMAC + Idempotency-Key + userId ЗААВАЛ)
                       ▼
                 api/routes/transactions.js
                       │ zod validate → normalizeBody
                       ▼
                 api/classify.js
        ┌──────────────┴──────────────┐
        │ override? → тэр ангилал
        │ income?   → 'Орлого'
        │ keyword?  → тэр ангилал
        │ үгүй      → category=NULL, status='pending_review' (+AI санал)
        └──────────────┬──────────────┘
                       ▼
              SQLite: transactions (user_id-тай)
                       │
        ┌──────────────┼───────────────────────────┐
        ▼              ▼                           ▼
  Dashboard (React)  Discord bot (owner)   Telegram bot (бүх хэрэглэгч)
        │              │ polling → embed+товч      │ polling → мессеж+товч
        └──────────────┴───────────────────────────┘
                       │ PATCH /api/transactions/:id/category
                       │ (applyToAll=true → learned override үүснэ)
                       ▼
              Дараагийн ижил мерчант АВТОМАТААР ангилагдана
```

**pending_review-ийн амьдралын мөчлөг:** 3 хоног (`PENDING_AUTO_CLASSIFY_DAYS`) дотор
хэрэглэгч хариулаагүй бол → автоматаар **"Бусад"** болно (хэрэглэгч аль хэдийн мартсан
байдаг гэсэн бодлого). Гараар зассан мөрийг ХӨНДӨХГҮЙ.

### ★ ХОЁР ЕРТӨНЦИЙН ЗААГ (020-аас хойш ЗААВАЛ ойлгох)

Гүйлгээ DB-д ОРСНЫ дараа **хоёр өөр ертөнцөд** зэрэг оршино:

```
                     SQLite: transactions
                              │
        ┌─────────────────────┴─────────────────────┐
        ▼                                           ▼
  «ҮЛДЭГДЛИЙН ертөнц»                      «ШИНЖИЛГЭЭНИЙ ертөнц»
  (юу БОДИТООР болсон)                     (би юунд зарцуулдаг вэ)
        │                                           │
  getBalanceAnchor                          getSummary (buildWhere budgetOnly)
  getCurrentBalance                         getMonthly
  getDailyTxnStats                          getByCategory
  getDailyTransactionRows                   getCycleSpend
  balanceHistory.js                                 │
        │                                   ШҮҮЛТҮҮД:
  ⚠️ ЯМАР Ч ШҮҮЛТГҮЙ —                      • excluded_from_budget = 0   (015)
  БҮТЭН amount, БҮХ мөр.                    • NET_AMOUNT = amount −
  excluded_amount / project_id                excluded_amount            (016)
  хоёуланг нь ҮЛ ТООНО.                     • project_id IS NULL         (020)
```

**Дүрэм:** мөнгө дансаснаас БОДИТООР гарсан тул `account_balance` түүнийг тусгасаар
байна. Хасалт (015/016) ба төсөл (020) нь зөвхөн **"би юунд зарцуулдаг вэ"** гэсэн
асуултын хариуг өөрчилнө — **ҮЛДЭГДЛИЙГ ХЭЗЭЭ Ч БИШ**. Шинэ шүүлт нэмэх бол ЗӨВХӨН
баруун баганын 4 функцэд; зүүн баганад хүрвэл үлдэгдэл эвдэрнэ.

`listTransactions` (Бүртгэл хүснэгт) нь **аль алинд нь ордоггүй** — ҮРГЭЛЖ бүх мөрийг
бүтэн дүнгээр харуулна, эс бөгөөс хэрэглэгч хасалт/төслөө буцааж САЛГАХ БОЛОМЖГҮЙ болно.

---

## 5. API endpoint-ууд (бүгд `/api` дор)

### Auth (`routes/auth.js`) — PUBLIC хэсэг rate-limit-тэй, auth шаардахгүй
| Method | Зам | Тайлбар |
|---|---|---|
| GET | `/auth/google` | Consent руу redirect (**минимал scope**: openid/email/profile) |
| GET | `/auth/google/callback` | Код солих → allow-list эсвэл open signup → JWT-г SPA руу fragment-аар |
| GET | `/auth/google/calendar/callback` | Calendar холболтын callback (`calendar_oauth_state`) |
| GET | `/auth/gmail/callback` | Gmail холболтын callback (`gmail_oauth_state`) |
| POST | `/auth/register`, `/auth/login` | Default **OFF** (`AUTH_LOCAL_ENABLED=false` → 404) |
| POST | `/auth/refresh` | Access token сэргээх |

### Auth (JWT шаардана)
| Method | Зам | Тайлбар |
|---|---|---|
| GET | `/auth/me` | `{email, picture, gmailConnected, calendarConnected, telegramConnected}` |
| GET | `/auth/google/calendar` | → `{url}` (consent эхлүүлэх) |
| POST | `/auth/google/calendar/disconnect` | |
| GET | `/auth/gmail/connect` | → `{url}` |
| POST | `/auth/gmail/disconnect` | |

### Transactions (`routes/transactions.js`)
| Method | Зам | Тайлбар |
|---|---|---|
| POST | `/transactions` | **Ingest.** **018:** `subcategory` нь schema-д сонголттой боловч **route нь body-гийн утгыг АШИГЛАХГҮЙ** — зөвхөн `classify.js`-ийн шийдвэр (= таарсан override-ийн дэд ангилал) бичигдэнэ. Listener дэд ангилал ХЭЗЭЭ Ч илгээхгүй. Machine (`X-API-Key`) үед `userId` ЗААВАЛ — дутуу бол 400 (owner fallback БАЙХГҮЙ). JWT үед `req.userId`. **017:** сонголттой `emailReceivedAt` (ISO 8601 UTC, `z.string().datetime()`) — байхгүй/`null` бол NULL (хуучин listener payload татгалзагдахгүй), ISO биш утга → 400 |
| GET | `/transactions` | Шүүлт: `q, type, category, from, to, minAmount, maxAmount, status, limit, offset`. Мөр бүр `SELECT *` — **017-оос хойш `email_received_at`** (ISO UTC эсвэл `null`) хариунд орно |
| GET | `/transactions/pending` | Ангилаагүй жагсаалт |
| GET | `/transactions/:id` | Нэг гүйлгээний одоогийн төлөв (bot-д). Мөн `email_received_at` буцна |
| PATCH | `/transactions/:id/category` | Баталгаажуулах/ангилал засах. Body `{category, applyToAll?, merchantPlace?, note?, subcategory?}`. **018 — ДЭД АНГИЛАЛ (сонголттой):** байхгүй/`null`/`''` → хөндөхгүй (одоогийн бүх клиент ийм). Өгсөн бол `subcategoryValid(category, sub)`-ээр шалгана; харьяалагдахгүй бол **400** (мөр ХӨНДӨГДӨХГҮЙ, override ч үүсэхгүй). Хүчинтэй бол мөрөнд бичигдэж, `applyToAll=true` үед **override дээр ч** хадгалагдана → дараагийн ижил мерчант ХОЁУЛАНГ нь автоматаар авна. Ангилал солиход харьяалагдахгүй болсон хуучин дэд ангилал **NULL болж цэвэрлэгдэнэ** (§8.0 гэрээ). Хариунд `subcategory` буцна. **`learn = !!applyToAll` ГАГЦХҮҮ** — `merchantPlace`/`note` дангаараа override үүсгэхээ БОЛЬСОН (өмнө нь авто-эскалаци хийдэг байсан). `applyToAll=true` → тэр мерчантын бүх мөр + `category_overrides`; `false` → зөвхөн тухайн мөр. Хоёр зам ч `manually_edited=1`, талбар нь `COALESCE` (хоосноор дарж бичихгүй). **018 — ТӨРЛИЙН ШАЛГАЛТ:** гишүүнчлэлийн шалгалтын дараа мөрийн `row.type`-тай нийцлийг `isCategoryAllowedFor()`-оор шалгана; тохирохгүй бол **400** (ж: зарлаган мөрөнд `Орлого`). Клиентийн шүүлтэд НАЙДАХГҮЙ — шууд PATCH-ийг ЭНД хаана; татгалзсан хүсэлт override ч үүсгэхгүй |
| PATCH | `/transactions/:id/note` | Тэмдэглэл/газрын нэр — **ангилал хөндөхгүй, override үүсгэхгүй**. Body `{note?, merchantPlace?}`: **body-д БАЙГАА талбарыг Л шинэчилнэ**; тодорхой хоосон string → `NULL` (утга устгах боломж); хоёулаа байхгүй → 400. Хариу `{status:'ok', id, note, merchantPlace}` |
| PATCH | `/transactions/:id/project` | **ТӨСӨЛД холбох / салгах (020).** Body `{projectId: number\|null}` — `null` нь САЛГАНА (гүйлгээ сарын урсгалд буцна). Талбар дутуу / эерэг бүхэл тоо ч null ч биш → **400**; гүйлгээ олдохгүй → **404**; өөр хэрэглэгчийн (эсвэл байхгүй) төсөл → **400** (хоёр талын эрхийн шалгалт: `getById(req.userId,…)` + `projectBelongsToUser`). ⚠️ `category`/`subcategory`-д ХҮРЭХГҮЙ (ортогональ, §8), `manually_edited`-д Ч ХҮРЭХГҮЙ (төсөлд харьяалуулах нь ангиллын засвар БИШ тул pipeline-ийн дахин ангилалаас хамгаалах ЁСГҮЙ — 015/016-гийн хасалтаас ЭНД ЯЛГААТАЙ). ⚠️ Үлдэгдэлд ХЭЗЭЭ Ч нөлөөлөхгүй. Хариу `{status:'ok', id, projectId}` |
| PATCH | `/transactions/:id/exclusion` | **Төсвөөс хасах/буцаах.** Body `{excluded: boolean}` (бүхлээр нь) **ЭСВЭЛ `{excludedAmount: number}`** (016 — хэсэгчилсэн, `[0, amount]`). Хоёулаа байхгүй / буруу төрөл → 400; `excludedAmount > amount` → **400**. Хасалт байхад `manually_edited=1`. Хариу `{excluded (=БҮРЭН хасагдсан эсэх), excludedAmount, netAmount, manuallyEdited}`. ⚠️ ЗӨВХӨН төсөв/ангилал/шинжилгээнд нөлөөлнө — **үлдэгдэлд ХЭЗЭЭ Ч нөлөөлөхгүй**. Өрийн бичлэгтэй холбоотой гүйлгээний хасалтыг гараар **өөрчлөх** гэвэл **409** (эхлээд дэвтрээс салгана; утга өөрчлөгдөхгүй no-op дуудалт зөвшөөрөгдөнө) |

### Meta / Analytics (`routes/meta.js`)
| Method | Зам | Тайлбар |
|---|---|---|
| GET | `/summary` | Шүүлттэй нийт орлого/зарлага |
| GET | `/monthly?months=12` | Сараар |
| GET | `/analytics/by-category?month=YYYY-MM` | Сарын ангиллын задаргаа |
| GET | `/analytics/by-category/transactions?month=YYYY-MM&category=<нэр>` | **021 — дээрх хувингийн ГҮЙЛГЭЭНҮҮД** (dashboard-ын accordion drill-down, READ-ONLY). `category` нь by-category-ийн буцаасан хувингийн **ЯГ ТЭР утга**: ангиллын **НЭР** (DB-д хадгалагддаг утга) эсвэл `'Ангилаагүй'` псевдо-хувин — ⚠️ индекс/дарааллаар БИШ (§13.12), танихгүй нэрийг **ТААМАГЛАХГҮЙ** → хоосон жагсаалт. ⚠️ Хамруулах дүрэм нь `by-category`-тай **ЯГ ИЖИЛ**: `db.js`-ийн дундын `CATEGORY_BUCKET_SQL` + `monthFlowWhere()` фрагментүүд (давхардсан predicate бичихийг ХОРИГЛОНО — зөрвөл жагсаалтын нийлбэр мөрийн дүнтэй чимээгүй таарахаа болино). Зөвхөн ЗАРЛАГА · `txn_date` NOT NULL · `excluded_from_budget=0` · `project_id IS NULL`. Хариу `{status:'ok', month, category, rows, total, count}`; мөр бүр `id, txn_date, description, merchant_place, note, amount, excluded_amount` (**шинэ нь дээр**; `amount` нь БҮТЭН дүн). `total` нь **ЦЭВЭР** нийлбэр = `by-category`-ийн тэр хувингийн `total`, `count` нь түүний `count`. **Хуудаслалт ЗОРИУД БАЙХГҮЙ** (нийлбэр таарах гэрээг хадгалахын тулд). Буруу `month` / `category` дутуу → 400 |
| GET | `/balance` | **Одоогийн үлдэгдэл** = сүүлийн `account_balance`-тай мөр. Байхгүй бол `null` |
| GET | `/balance-history?range=90d\|from=&to=` | Өдөр тутмын үлдэгдлийн сэргээлт + өдөр бүрийн гүйлгээ (drill-down) + `gaps`. Anchor байхгүй бол `available:false` (**хуурамч тоо хэзээ ч гаргахгүй**) |
| GET | `/fx-rates` | Амьд USD/EUR→MNT (провайдер унавал 502) |
| GET | `/categories` | 10 ангилал — **ШҮҮГДЭХГҮЙ** (бүтэн жагсаалт). Төрлөөр шүүх нь picker-ийн ажил (`isCategoryAllowedFor`), учир нь энэ жагсаалтыг App нэг л удаа татаж, мөр бүрд дахин ашигладаг |
| POST | `/ai-categorize` | AI санал (дотоод). **018:** prompt-ын нэр дэвшигчээс зөвхөн орлогын ангилал ХАСАГДСАН — AI салаа нь зөвхөн зарлагын мөрөнд хүрдэг тул "Орлого" санал ҮРГЭЛЖ буруу байсан |
| GET/POST | `/overrides` | Learned override жагсаах/нэмэх. **018:** мөр бүр `subcategory` (nullable) агуулна — `PATCH /:id/category`-ийн `applyToAll` замаар бичигдэнэ; `classify.js` ingest дээр ХОЁУЛАНГ нь хэрэглэнэ. **018 (ХЭСЭГЧИЛСЭН шалгалт):** override нь тодорхой гүйлгээнд БИШ, мерчантын хэв шинжид хамаардаг тул `type` тодорхойлох БОЛОМЖГҮЙ — таамаглахгүй. Зөвхөн эргэлзээгүйг хаана: **зөвхөн орлогын ангилал → 400** (орлого автоматаар ангилагддаг тул илүүц, зарлагад буруу). Зарлагын ангилал нь override-ийн ХЭВИЙН хэрэглээ — хөндөөгүй |

### Budget (`routes/budget.js`)
`GET/PUT /settings` · `GET /budget-status?cycle=current` · `GET/PUT /budget-allocations` ·
`GET/POST /events` · `DELETE /events/:id`

`settings` бүтэц (zod `.strict()`): `salaryAmount` (null боломжтой), `budgetFloor`,
`paydayDay` (1–28), `usdMnt`, `eurMnt`, **`subscriptions[]` `{name, day, amount, currency}`**
(022 — өмнө нь `{name, day, amountUsd}`), `categoryAllocations[]` `{category, amountMnt}`.

★ **ЗАХИАЛГЫН ВАЛЮТ (022) — ХОЙШХИ НИЙЦТЭЙ БАЙДАЛ, DB ДАХИН БИЧИХГҮЙ.**
`currency` нь **MNT / USD / EUR** (`config/currency.js`); дутуу бол **MNT**, танихгүй
утга → **400** (`.strict()` ХЭВЭЭР). **PUT нь ХУУЧИН `{amountUsd}` хэлбэрийг ч
хүлээж авна** (→ `{amount, currency:'USD'}` болж хөрвөөд persist болно), харин
`amount` ба `amountUsd`-ийг ЗЭРЭГ, эсвэл `amountUsd`-ийг `currency`-тэй хамт
илгээвэл **400** (хоёрдмол утга). Хадгалагдсан ХУУЧИН мөрүүд дээр ямар ч
**bulk UPDATE АЖИЛЛААГҮЙ** — `db.getSettings()` нь УНШИХ үед
`normalizeSubscriptions()`-ээр хөрвүүлдэг тул backend-ийн БҮХ уншигч
(`GET /settings`, `/budget-status` …) шинэ хэлбэрийг л хардаг; хэрэглэгч
дараагийн удаа Хадгалах дарахад шинэ хэлбэр өөрөө persist болно.
⚠️ Захиалга нь **төлөвлөлт** тул `/budget-status`-ийн тоонд ОРДОГГҮЙ — энэ
хөрвүүлэлт түүний нийт дүнг ХЭЗЭЭ Ч хөндөхгүй (тестээр түгжигдсэн).

### Manual savings (`routes/manualSavings.js`)
`GET / POST /manual-savings` · `PUT/DELETE /manual-savings/:id`
`{date, type:'deposit'|'withdrawal', currency:'MNT'|'EUR', amount>0, note}`.
Balance = валют тус бүрээр тэмдэгт нийлбэр — **backend хэзээ ч хөрвүүлэхгүй**.

### Өр төлбөрийн дэвтэр (`routes/debtLedger.js`, бүгд `/api/debt-ledger` дор)
| Method | Зам | Тайлбар |
|---|---|---|
| GET | `/debt-ledger` | Жагсаалт (шинэ нь эхэнд). Шүүлт: `?counterparty=`, `?status=open\|settled` |
| GET | `/debt-ledger/balances` | **Хүн × валют** тус бүрийн цэвэр үлдэгдэл (зөвхөн `open`). `[{counterparty, currency, net, direction}]` — `net>0` = тэр хүн ХЭРЭГЛЭГЧИД өртэй. Тэг болж цэвэршсэн хосыг буцаахгүй |
| POST | `/debt-ledger` | `{counterparty, direction:'i_lent'\|'i_borrowed', amount>0, currency:'MNT'\|'EUR', entryDate, note?, linkedTransactionId?, exclusionShare?}`. Холбоос өгвөл тэр гүйлгээнээс **ЭНЭ бичлэгийн хувь хэмжээг** (`exclusionShare ?? amount`) **атомоор** төсвөөс хасна |
| PATCH | `/debt-ledger/:id` | Засах / хаах (`{status:'settled', settledTransactionId?}`) / дахин нээх / **`exclusionShare` засах**. Холбоос солих/салгах/хувь хэмжээ өөрчлөгдөх бүрд хөндөгдсөн БҮХ гүйлгээний хасалт дахин тооцоологдоно |
| POST | `/debt-ledger/:id/repay` | **ХЭСЭГЧИЛСЭН БУЦААЛТ (019).** `{amount>0, entryDate, note?, linkedTransactionId?, exclusionShare?}`. Эх бичлэгийг ЗАСАХГҮЙ — **эсрэг `direction`-той ТУСДАА эвент** үүсгэнэ (`repays_entry_id` = эх id). `counterparty`/`currency` нь эх бичлэгээс **өвлөгдөнө** (өөр хүн/валют руу буцаах боломжгүй). Хариу: `{entry, outstanding, balances}` |
| DELETE | `/debt-ledger/:id` | Устгах + хөндөгдсөн гүйлгээг дахин тооцоолно (зөвхөн энэ бичлэгийн хувь хэмжээ чөлөөлөгдөнө). **019:** ЭХ бичлэг уствал түүний буцаалтууд **ХАМТ устана** (өнчин эвент үлдвэл үлдэгдлийг ХУДАЛ сөрөг болгоно) |

⚠️ **БУЦААЛТЫН ЗАГВАР (019) — netting, mutation БИШ.** "Мөнх-од 50,000₮ өртэй" дээр
20,000₮ буцаахад эх мөрийн `amount` ХЭВЭЭР 50,000 үлдэж, −20,000-ын шинэ эвент нэмэгдэнэ;
үлдэгдэл нь бүх эвентийн **тэмдэгтэй нийлбэр** (30,000₮). Түүхэнд ХОЁУЛАА харагдана.
`GET /debt-ledger` нь мөр бүрт `repaid` (нээлттэй буцаалтуудын нийлбэр) ба `outstanding`
(`amount − repaid`) нэмж буцаана; буцаалтын эвент дээр хоёулаа **0**.
Алдаа: `OVER_REPAYMENT` (үлдэгдлээс их), `ALREADY_SETTLED` (хаагдсан өр дээр),
`NOT_AN_ENTRY` (буцаалт руу дахин буцаалт) — бүгд **400**; эх бичлэг олдохгүй бол **404**.

⚠️ **"Хаах" (settle) нь буцаалтууд руугаа ЗААВАЛ дамжина.** Эс бөгөөс эх мөр
`settled` болж үлдэгдлээс гарахад −20,000-ын буцаалт **нээлттэй үлдэж** цэвэр
үлдэгдэл **−20,000** буюу "та тэр хүнд өртэй" гэсэн ХУДАЛ дүн гарна. `updateDebtEntry()`
нь `status` солигдоход `repays_entry_id = :id` бүх хүүхдийг мөн адил `settled`/`open`
болгоно (нэг транзакцид). Буцаалтгүй бичлэгийн зан төлөв 015-тай **ЯГ ИЖИЛ** хэвээр.

⚠️ **ОРЛОГЫН АВТОМАТ ХАСАЛТ (019-ийн гол зорилго).** Банкаар ирсэн буцаалтыг
`linkedTransactionId`-аар холбоход тэр **ОРЛОГЫН** гүйлгээ `excluded_from_budget=1`,
`manually_edited=1` болж сарын орлого **хиймлээр өсөхгүй**. Механизм нь 015/016-гийн
хасалттай ЯГ ИЖИЛ (`NET_AMOUNT` + `excluded_from_budget=0` шүүлт нь `type='income'`
мөрөнд адилхан үйлчилдэг тул ШИНЭ КОД шаардаагүй). Бэлнээр буцаах = холбоосгүй эвент,
**БҮРЭН ХҮЧИНТЭЙ**. Устгах/салгахад хасалт **буцна** (`excluded_from_budget=0`) — гэхдээ
ӨӨР бичлэг тэр гүйлгээг лавлаж байвал түүний хувь **ҮЛДЭНЭ** (reference count).

⚠️ **Олон бичлэг = НИЙЛБЭР (016).** Нэг гүйлгээг олон өрийн бичлэг лавлаж болно
(90,000₮ хоолны данс: Болд 30к + Гана 25к). Гүйлгээний `excluded_amount` = холбогдсон
БҮХ бичлэгийн хувь хэмжээний нийлбэр. Нэг нь салахад **зөвхөн түүний хувь** хасагдаж,
үлдсэн нь **лавлагаануудаас дахин тооцоологдоно** (`recomputeTransactionExclusion()` —
тоолуур нэмэгдүүлдэггүй тул retry/давхар дуудалтад ч зөв). `isTransactionReferencedByOtherDebt()`
нь гараар хасалт өөрчлөхийг хориглох (409) шалгалтад үлдсэн.

⚠️ **Валют:** өрийн бичлэг ба холбогдох гүйлгээний валют ЗААВАЛ таарна
(20 EUR-ыг MNT гүйлгээнээс хасах боломжгүй) — таарахгүй бол **400 `CURRENCY_MISMATCH`**.
Хувь хэмжээний нийлбэр гүйлгээний дүнг давбал **400 `OVER_EXCLUSION`**. Хоёулаа
`db.js`-ийн `ExclusionError`-оор шидэгдэж, SQLite транзакц **бүхэлдээ rollback** болно
(тал дутуу төлөв үүсэхгүй). `debt_ledger` + `transactions` хоёуланд бичих үйлдэл бүр
**нэг SQLite транзакцид** ороосон.

### Төсөл (`routes/projects.js`, бүгд `/api/projects` дор — 020)
| Method | Зам | Тайлбар |
|---|---|---|
| GET | `/projects` | Жагсаалт (шинэ нь эхэнд) + тус бүрийн **бодит P&L**. Мөр бүр: `{id, name, status, plannedExpenseMnt, plannedIncomeMnt, startDate, endDate, note, createdAt, txnCount, actual:{currency:'MNT', expense, income, net}, actualByCurrency:[{currency, expense, income, net, count}]}`. НЭГ query-ээр (N+1 БАЙХГҮЙ) |
| GET | `/projects/:id` | Дээрхийн бүх талбар + `transactions[]` (хавсрагдсан гүйлгээ, `txn_date DESC`). Олдохгүй → 404 |
| POST | `/projects` | zod **`.strict()`**: `{name (1–120), status?, plannedExpenseMnt?, plannedIncomeMnt?, startDate?, endDate?, note?}`. `status` DEFAULT `'planning'`. `startDate > endDate` → **400**. Танихгүй талбар (ж: `category`) → **400** |
| PATCH | `/projects/:id` | Бүх талбар сонголттой, өгсөнийг Л шинэчилнэ. Хоосон body → 400. Огнооны дараалал нь **ЗАСВАРЫН ДАРААХ** төлөв дээр шалгагдана (нэгийг нь л сольж болно) |
| DELETE | `/projects/:id` | **Гүйлгээ ХЭЗЭЭ Ч устахгүй** — эхлээд `project_id=NULL` болгож САЛГААД (нэг транзакцид) дараа нь төслийг устгана. Хариу `{deleted, detached}` (`detached` = сарын урсгалд буцсан гүйлгээний тоо) |

⚠️ **P&L-ийн ХОЁР ДҮРЭМ.**
1. **БҮТЭН `amount`** — `NET_AMOUNT` (`excluded_amount`) **БИШ**. Төсөл тэр мөнгийг
   БОДИТООР зарцуулсан; "хэн хэнд өртэй" гэдэг нь өрийн дэвтрийн ТУСДАА асуулт.
   Тиймээс 90,000₮-ийн хоол дээр 55,000₮ хасалт байсан ч төслийн зардал **90,000₮**.
2. **ВАЛЮТ ТУС БҮРЭЭР** (manual_ledger / debt_ledger-ийн ЯГ ТЭР философи) — backend
   ХЭЗЭЭ Ч хөрвүүлэхгүй. `actual` нь **зөвхөн MNT** (толгойн дүн; MNT мөр байхгүй бол
   тэг), бусад валют `actualByCurrency`-д ТУСДАА мөрөөр. 300 EUR нь 500,000₮ дээр
   ХЭЗЭЭ Ч нэмэгдэхгүй. `planned_*_mnt` нь зөвхөн MNT.

⚠️ **Орлого/зарлагын чиглэл** нь `type` (`'expense'`|`'income'`) — систем даяарх ганц
механизм (`amount` ҮРГЭЛЖ эерэг). Төслийн P&L шинэ логик ЗОХИОГООГҮЙ.

### Telegram (`routes/telegram.js`, JWT-only)
`POST /telegram/link-code` (6 оронтой, 10 мин) · `POST /telegram/unlink`

### Бусад
`GET /health` (auth-гүй). Бүх хариу `{status:'ok'|'error', ...}` хэлбэртэй.

---

## 6. Өгөгдлийн сан

**Хоёр тусдаа SQLite файл:**
1. `data/listener.sqlite` — listener-ийн state (lastSeenUid, боловсруулсан messageId, push статус)
2. `api/data/transactions.sqlite` — **бодит өгөгдөл**. Бүх миграц `api/db.js`-ийн `migrate()` дотор, идемпотент (`hasColumn()` шалгалт).

| Хүснэгт | Гол багана |
|---|---|
| `transactions` | `user_id, amount, currency, txn_date, type, category, **subcategory** (TEXT NULL — ангилал доторх нарийвчлал, МОНГОЛ label; 018, backfill БАЙХГҮЙ), status, description, merchant_place, is_pos, note, ai_suggested_category, ai_confidence, manually_edited, account_balance, **email_received_at** (TEXT NULL — банкны мэдэгдэл ирсэн цаг, ISO 8601 **UTC**; имэйлийн `Date:` header, 017), **excluded_amount** (REAL NOT NULL DEFAULT 0, `CHECK ≥0`), **excluded_from_budget** (=БҮРЭН хасагдсан эсэх, `excluded_amount ≥ amount` үед 1 — бичилт бүр дээр дахин тооцоологдоно), **project_id** (INTEGER NULL → projects.id, ON DELETE SET NULL — 020; NULL = ердийн сарын урсгал, утгатай = ЗӨВХӨН тэр төслийн P&L-д), message_id (UNIQUE)` |
| `category_overrides` | `user_id, merchant_pattern, category, **subcategory** (TEXT NULL — 018; сурсан дэд ангилал, ingest дээр хэрэглэгдэнэ), friendly_name, default_note` — `UNIQUE(user_id, merchant_pattern)` |
| `users` | `id, email UNIQUE, password_hash, role, google_sub, picture` |
| `user_settings` | `user_id PK, data (JSON)` |
| `personal_events` | `id, user_id, title, date, amount_mnt` |
| `google_tokens` | `user_id PK, refresh_token, scope, calendar_connected, gmail_refresh_token, gmail_scope, gmail_email, gmail_connected, gmail_status, gmail_oauth_client` — **token-ууд ШИФРЛЭГДСЭН** |
| `budget_allocations` | `(user_id, category) PK, percent` |
| `telegram_links` | `user_id PK, chat_id UNIQUE` |
| `telegram_link_codes` | `code PK, user_id, expires_at, used` |
| `telegram_notifications` | `(transaction_id, chat_id) PK, message_id` |
| `manual_ledger_entries` | `user_id, entry_date, type, amount, currency, amount_eur, exchange_rate, note` |
| `debt_ledger` | `user_id, counterparty, direction ('i_lent'\|'i_borrowed'), amount (CHECK>0), currency ('MNT'\|'EUR'), entry_date, note, status ('open'\|'settled'), linked_transaction_id (→transactions, ON DELETE SET NULL), settled_transaction_id (мөн адил), **exclusion_share** (REAL NULL — холбосон гүйлгээнээс эзлэх хэсэг; NULL = `amount`), **repays_entry_id** (INTEGER NULL → debt_ledger.id — 019: буцаалтын эвент АЛЬ өрийг барагдуулж буй нь; NULL = энгийн зээл/зээллэг), created_at, settled_at` |
| `projects` | **020** — `id, user_id (→users), name, status ('planning'\|'active'\|'closed', DEFAULT 'planning'), planned_expense_mnt (REAL NULL), planned_income_mnt (REAL NULL), start_date, end_date, note, created_at`. Индекс: `idx_projects_user`. ⚠️ **АНГИЛАЛ БИШ** — `category_overrides`-той ХОЛБООГҮЙ, гүйлгээний `category` хэвээр үлдэнэ (§8) |

**Миграцын түүх (20):** 001–004 үндсэн + dashboard/AI/note · **005** auth+multi-tenant
(`user_id` бүх хүснэгтэд, `category_overrides`-г table-rebuild хийсэн) · 006 settings+events ·
007 google_sub/picture + google_tokens · 008 budget_allocations · 009 Gmail multi-tenant
баганууд + **token encryption backfill** · 010 Telegram хүснэгтүүд · 011 `gmail_oauth_client`
marker · 012 `account_balance` · 013 `manual_ledger_entries` · 014 `currency` багана ·
**015** `debt_ledger` хүснэгт (+3 индекс) БА `transactions.excluded_from_budget`
(`INTEGER NOT NULL DEFAULT 0` — хуучин мөр бүгд 0, **backfill шаардлагагүй**) ·
**016** ХЭСЭГЧИЛСЭН ХАСАЛТ: `transactions.excluded_amount` (`REAL NOT NULL DEFAULT 0
CHECK (excluded_amount >= 0)`) + **backfill** `UPDATE … SET excluded_amount = amount
WHERE excluded_from_budget = 1` (хуучин бүрэн хасагдсан мөр зан төлөвөө ЯГ хадгална),
`debt_ledger.exclusion_share` (`REAL NULL`), БА багана хоорондын хязгаарын **2 trigger**
(`trg_txn_excluded_amount_ins/upd` — `NEW.excluded_amount > NEW.amount + 1e-6` үед
`RAISE(ABORT)`; SQLite-д cross-column CHECK бичих боломжгүй тул trigger).
`excluded_from_budget` **УСТГААГҮЙ** — "бүрэн хасагдсан" гэсэн уламжлагдсан туг болж
бичилт бүр дээр дахин тооцоологдоно (хуучин уншигч код бүр зөв хэвээр). ·
**017** МЭДЭГДЭЛ ИРСЭН ЦАГ: `transactions.email_received_at` (`TEXT`, nullable,
DEFAULT NULL, **backfill ХИЙХГҮЙ** — 012-ын `account_balance`-тай ижил философи).
Голомтын имэйлийн BODY-д зөвхөн ОГНОО (цаггүй) байдаг тул цагийн эх сурвалж нь
Gmail имэйлийн `Date:` header (`simpleParser` → `parsed.date`). ISO 8601 **UTC**-ээр
хадгална; дэлгэц/bot дээр л УБ (Asia/Ulaanbaatar) болгож хөрвүүлнэ.
⚠️ `txn_date` **ХӨНДӨГДӨӨГҮЙ** — огноо (YYYY-MM-DD) хэвээрээ (budgetCycle.js /
balanceHistory.js / `/balance-history` бүгд түүнд тулгуурладаг). ·
**018** ДЭД АНГИЛАЛ: `transactions.subcategory` БА `category_overrides.subcategory`
(хоёул `TEXT`, nullable, DEFAULT NULL, **backfill ХИЙХГҮЙ** — 012/017-тэй ижил
философи, одоо байгаа БҮХ мөр NULL хэвээр). Хадгалагдах утга нь **МОНГОЛ LABEL**
(ангиллынхтай ЯГ ИЖИЛ гэрээ — id ХЭЗЭЭ Ч DB-д орохгүй).
**019** ХЭСЭГЧИЛСЭН БУЦААЛТ: `debt_ledger.repays_entry_id`
(`INTEGER NULL REFERENCES debt_ledger(id) ON DELETE SET NULL`) + `idx_debt_ledger_repays`.
Additive, nullable, DEFAULT NULL, **backfill ХИЙХГҮЙ** — хуучин БҮХ мөр NULL
(= энгийн зээл/зээллэг) хэвээр. Буцаах нь баганыг орхих/устгахтай тэнцүү.
⚠️ **ЯАГААД `direction`-д "repayment" гэсэн ШИНЭ УТГА НЭМЭЭГҮЙ вэ:** тэр баганын
`CHECK (direction IN ('i_lent','i_borrowed'))` нь `CREATE TABLE` дотор шатсан бөгөөд
SQLite-д CHECK өргөтгөх ганц зам нь **12 алхамт table rebuild** (additive БИШ,
өгөгдөлд эрсдэлтэй). Буцаалт нь netting-ийн хувьд эх бичлэгийн **ЭСРЭГ direction**-той
эвенттэй ЯГ ижил утгатай тул `getDebtBalances()`-ийн query **ӨӨРЧЛӨГДӨХГҮЙГЭЭР** зөв
ажиллана: `+50,000 (i_lent) + −20,000 (i_borrowed) = 30,000`. ·
**020** ТӨСӨЛ: `projects` хүснэгт (+`idx_projects_user`) БА
`transactions.project_id` (`INTEGER NULL REFERENCES projects(id) ON DELETE SET NULL`)
+ `idx_txn_project`. Additive, nullable, DEFAULT NULL, **backfill ХИЙХГҮЙ** — хуучин
БҮХ мөр `project_id IS NULL` (= сарын урсгал) хэвээр. `ALTER TABLE`-ээр FK-тай багана
нэмэх нь DEFAULT NULL үед хүчинтэй (019-ийн `repays_entry_id` баталсан).
⚠️ `ON DELETE SET NULL` нь **хамгаалалтын тор**, гэрээ нь БИШ: `deleteProject()` нь нэг
транзакцид гүйлгээнүүдийг **ТОДОРХОЙ** салгаад дараа нь устгана (`deleteDebtEntry`-ийн
ижил загвар). ·

⚠️ **АНГИЛАЛ НЭМЭХЭД МИГРАЦ ШААРДАХГҮЙ (2026-11-30, «Аялал жуулчлал»-аар
батлагдсан).** `transactions.category` нь **чөлөөт TEXT, nullable**; ангиллын
enum, `CHECK`, FK ч, lookup хүснэгт ч БАЙХГҮЙ. Тиймээс шинэ дээд түвшний
ангилал нэмэх нь **схем ОГТ хөндөхгүй** — миграцын гинж **020-д зогссон хэвээр**.
(`db429f6`-ийн миграц 018 нь ЗӨВХӨН дэд ангиллын `subcategory` баганад
зориулагдсан байсан; "2 шинэ ангилал" хэсэг нь `config/categories.js` дээр л
амьдарсан.) `api/test/travel-category.test.js` нь ангиллын lookup хүснэгт
байхгүйг, `category` нь `TEXT`/nullable хэвээрийг түгжсэн.

⚠️ **ДУГААРЛАЛТЫН ТӨӨРӨГДӨЛ:** §15-д "016/017/**018**/**019**" гэж бичигдсэн
зарим тэмдэглэгээ нь **ФИЧЕРИЙН БАГЦЫН шошго** — applicability (§8.1) ба тогтмол id
(§14) хоёр нь миграц ОГТ НЭМЭЭГҮЙ. Тиймээс миграцын гинж 017 → **018** (дэд ангилал)
→ **019** (хэсэгчилсэн буцаалт) гэж үргэлжилнэ. Дараагийн миграцын дугаарыг ҮРГЭЛЖ
`api/db.js`-ийн `migrate()`-ээс уншина, баримтаас БИШ.

PRAGMA: `journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`.
WAL нь **олон процесс** (api + listener + 2 bot) нэг файлыг зэрэг ашиглах боломж өгдөг.

---

## 7. Аюулгүй байдал / Auth загвар

### 7.1 Гурван төрлийн дуудагч
1. **Хүн (dashboard)** — `Authorization: Bearer <JWT>` → `req.userId`
2. **Machine (listener, discord)** — `X-API-Key` → `req.userId = owner` (хамгийн бага id)
3. **Telegram bot** — JWT-ээ **өөрөө mint хийдэг** (`telegram/jwtAuth.js`, `api/auth/jwt.js`-г
   ШУУД импортолж, ижил `JWT_SECRET`-ээр). chat_id → user_id resolve хийсний дараа тухайн
   хэрэглэгчийн нэрийн өмнөөс API дуудна → одоо байгаа `req.userId` шүүлтээр автоматаар
   тусгаарлагдана (API талд шинэ auth логик шаардлагагүй).

### 7.2 ⚠️ Гурван өөр Google OAuth client (ХАМГИЙН ТӨӨРӨГДӨЛТЭЙ ХЭСЭГ)
| # | Хэрэглээ | Client type | Env |
|---|---|---|---|
| 1 | Listener-ийн Gmail IMAP (legacy owner seed) | **Desktop/Installed** | root `.env` `GOOGLE_CLIENT_ID`, `credentials.json`, `scripts/get-token.js` |
| 2 | Login + Calendar холболт | **Web application** | `LOGIN_GOOGLE_CLIENT_ID/SECRET` |
| 3 | Gmail холболт (dashboard Settings-ээс) | **Web application** | `GMAIL_GOOGLE_CLIENT_ID/SECRET` |

**Хатуу дүрэм:** Desktop-type client нь custom HTTPS `redirect_uri`-г ОГТ дэмждэггүй →
`redirect_uri_mismatch` гарна, засах арга байхгүй, зөвхөн зөв төрлийн шинэ client үүсгэх л
шийдэл. (Энэ алдаа удаан хугацаанд эрэлхийлэгдэж эцэст нь оношлогдсон.)

Мөн: Google refresh_token-ыг **олгосон ЯГ ТЭР client-ээр** л сэргээж болно (эс бөгөөс
`unauthorized_client`) → `gmail_oauth_client` багана ('desktop' | 'web') үүнийг тэмдэглэдэг,
`src/index.js` тухайн дансанд зөв clientId-г сонгоно.

### 7.3 CSRF
3 OAuth урсгал тус бүр өөрийн `state` namespace-тэй JWT ашиглана:
`oauth_state` / `calendar_oauth_state` / `gmail_oauth_state` → хооронд нь replay хийх боломжгүй.

### 7.4 Бусад хамгаалалт
- **Token encryption at rest** — AES-256-GCM. `TOKEN_ENC_KEY` нь root болон `api/.env`-д
  ИЖИЛ. **Солих ЁСГҮЙ** — солиход бүх хуучин token тайлагдахгүй болно.
- **Refresh token API хариуд ХЭЗЭЭ Ч буцахгүй** (зөвхөн `*Connected` boolean).
- Rate limit: 120/60сек (apiKey+IP). Body limit 100kb. `x-powered-by` OFF. `trust proxy` ON.
- timing-safe API key харьцуулалт.
- Ops alert payload-оос и-мэйл/token **scrub** хийгддэг.
- Per-user isolation: query бүр `req.userId`-аар шүүгдэнэ. `telegram/isolation.test.js` нь
  cross-user JWT-г жинхэнэ `api/app.js`-ээр reject хийхийг баталгаажуулдаг.

---

## 8. Ангиллын систем

**13 ангилал** (`config/categories.js`, тогтмол id + emoji + hex-тэй):

| # | Ангилал | id | emoji | hex | Хамаарал | Keyword |
|---|---|---|---|---|---|---|
| 0 | Гадуур хооллолт | `dining` | 🍽️ | `#E8703A` | expense | ✅ |
| 1 | Хүнсний зүйл | `grocery` | 🛒 | `#4F9D69` | expense | ✅ |
| 2 | Тээвэр | `transport` | 🚗 | `#E0A33E` | expense | ✅ |
| 3 | Орлого | `income` | 💰 | `#2E9E5B` | **income** | тусгай (type) |
| 4 | Шилжүүлэг & гэр бүл | `transfer` | 💸 | `#C2698F` | income+expense | тусгай |
| 5 | Захиалга & сервис | `subs` | 📱 | `#3FA9A0` | expense | ✅ |
| 6 | Боловсрол | `edu` | 📚 | `#5566B5` | expense | ✅ |
| 7 | Чөлөөт цаг / зугаа цэнгэл | `leisure` | 🎬 | `#8B6FB8` | expense | ✅ |
| 8 | Хувцас / гоо сайхан | `apparel` | 👕 | `#D86A92` | expense | ✅ |
| 9 | Бусад | `other` | 📦 | `#8A8275` | income+expense | тусгай (sweep) |
| 10 | Эрүүл мэнд (018) | `health` | 🏥 | `#C05746` | expense | ❌ **БАЙХГҮЙ** |
| 11 | Орон сууц & коммунал (018) | `housing` | 🏠 | `#5B7B9A` | expense | ❌ **БАЙХГҮЙ** |
| 12 | **Аялал жуулчлал** | `travel` | ✈️ | `#702BA1` | expense | ❌ **БАЙХГҮЙ** |

### ✈️ Аялал жуулчлал (`travel`) — ХҮРЭЭНИЙ ЗААГ

Заагийн асуулт нь **«хотоос гарах уу?»**:

| → **Аялал жуулчлал** | → **Тээвэр** (хэвээр) |
|---|---|
| онгоцны тийз, агаарын компани, онгоцны буудал | хот ДОТРЫН такси |
| ХОТ ХООРОНДЫН автобус, галт тэрэг | шатахуун |
| зочид буудал / хоноглолт | авто парк, авто засвар |
| тур, виз | хотын автобус |
| аялал захиалгын платформ (Agoda/Booking/Airbnb…) | |

- ⚠️ **KEYWORD БАЙХГҮЙ (зориуд).** `CATEGORY_RULES`-д бичлэг ОГТ алга — зөвхөн
  хэрэглэгчийн сонголт → сурсан override-оор (`applyToAll=true`) ангилагдана.
  Аялалын мерчант ingest дээр **`category=NULL, status='pending_review'`** руу
  унана (ямар ч өгөгдмөл хувин руу ОРОХГҮЙ). Шалтгаан: 16-тэмдэгтийн таслалт —
  production description дээр батлагдсан хуурамч таарлууд: `'air'` →
  `EB -HAIRTAI SHUU` / `0930 ZAIRMBOM` (зайрмаг), `'АВТО'` → `АВТО ЗАСВАР`.
- ⚠️ **«Тээвэр»-ээс keyword УСТГААГҮЙ** — аудит хийхэд (2026-11-30) хот
  хоорондын аялалд таарах keyword НЭГ Ч байгаагүй (бүгд шатахуун / хот дотрын
  такси / ерөнхий `transport`). Тиймээс ingest-ийн зан төлөв **100% хэвээр**.
- ⚠️ **МЭДЭГДЭЖ БУЙ ДАВХЦАЛ (ЗАСААГҮЙ):** Боловсролын `'book'` keyword нь
  `BOOKING.COM`-д ч таарна → захиалгын платформын гүйлгээ `pending_review` руу
  УНАХГҮЙ, автоматаар «Боловсрол» болно. Хэрэглэгч гараар засаад override
  үүсгэнэ (өгөгдөл алдагдахгүй). `'book'`-ийг устгах нь ном/сургалтын ОДОО
  БАЙГАА зан төлөвийг өөрчилнө тул тусдаа шийдвэр.
- **hex `#702BA1`** нь ΔE2000-аар сонгогдсон: хамгийн ойр ангилал (`edu`/`leisure`)
  -ээс **ΔE 19.2**, харин одоогийн 12-ийн өөрсдийн хамгийн ойр хос
  (`grocery`↔`income`) нь **ΔE 4.0** л. Cream `#F4EEE4` дээр контраст **7.14:1**,
  цагаан дээр **8.24:1**. Цэнхэр хүрээг зайлсхийсэн (`housing` + `edu` тэнд).
- **Дэд ангилал БАЙХГҮЙ** — `subcategoriesFor('travel')` → `[]` (ХЭВИЙН төлөв).
- ⚠️ **Миграц ШААРДААГҮЙ.** `transactions.category` нь чөлөөт TEXT, ангиллын
  enum/lookup хүснэгт байхгүй → шинэ ангилал нэмэх нь схем ОГТ хөндөхгүй.
  (`db429f6`-ийн миграц 018 нь ЗӨВХӨН дэд ангиллын `subcategory` баганад байсан.)

⚠️ 10/11-р ангилал нь **018-д ТӨГСГӨЛД нэмэгдсэн** (дунд нь БИШ), шинэ id-тай — хуучин
10-ын нэр/emoji/hex/эрэмбэ **юу ч өөрчлөгдөөгүй**. Хоёул **ЗӨВХӨН ЗАРЛАГА**
(`CATEGORY_APPLICABILITY`-д тодорхой бичигдсэн — fail-open дүрмээр орлогод "мултарч"
гарахгүй). Эдгээр нэмэгдсэнээр «Эрүүл мэндийн ангилал алга» гэсэн дутагдал хаагдсан.

**Дүрмүүд:**
- Keyword дүрэм **7 ангилалд** (Орлого/Шилжүүлэг/Бусад нь тусгай логикоор;
  health/housing/travel нь ЗОРИУД keyword-гүй — доороос үз).
- ⚠️ **Голомтын мерчант код 16 тэмдэгтэд ТАСЛАГДДАГ** (`0930 STOREBOM`, `THE LBOM`) —
  тиймээс keyword-оор ТААМАГЛАХГҮЙ. Жишээ: `'store'` гэдгийг Хүнсний зүйлээс ЗОРИУДААР
  хассан (STOREBOM-той давхцахаас сэргийлэв) — зөвхөн learned override-оор ангилагдана.
- `BOM` төгсгөлтэй = POS гүйлгээ (`detectIsPos`) → bot нь "Газрын нэр" асууна, бусад
  тохиолдолд "Шалтгаан" асууна.
- **"Бусад"-ыг автоматаар оноохгүй** — зөвхөн хэрэглэгч сонгоно (эсвэл 3 хоногийн sweep).
- **3 ангилалд keyword дүрэм БИЧИГДЭЭГҮЙ** (зориуд): `health` · `housing` · `travel`.
  Голомтын таслагдсан мерчант кодоос эмнэлэг/түрээс/аялалыг таамаглах нь
  эрсдэлтэй. Learned override-оор л ангилагдана (§14-ийн STOREBOM зарчимтай ижил).
  ⚠️ **Шинэ ангилал нэмэхдээ keyword бичих эсэхийг ЭНД шийд** — эргэлзвэл
  БҮҮ бич (pending_review нь буруу ангилснаас ҮРГЭЛЖ дээр).

### 8.0 ДЭД АНГИЛАЛ (subcategory) — 018

Ангилал доторх нарийвчлал: `Эрүүл мэнд → Шүд`, `Орон сууц & коммунал → Цахилгаан`.
Таксономи нь **өгөгдөл** хэлбэрээр `config/categories.js`-ийн `SUBCATEGORIES`-д:
эцэг ангиллын **тогтмол id** → эрэмбэлэгдсэн `{ id, label }` жагсаалт.

| Эцэг | Дэд ангиллууд (id → нэр) |
|---|---|
| `health` | `insurance` Даатгал · `clinic` Эмнэлэг · `pharmacy` Эм/эмийн сан · `dental` Шүд · `diagnostic` Оношилгоо |
| `housing` | `rent` Түрээс/зээл · `electric` Цахилгаан · `heating` Дулаан · `water` Ус |
| `dining` | `restaurant` Ресторан · `cafe` Кафе/кофе · `delivery` Хүргэлт |
| `grocery` | `supermarket` Супермаркет · `store` Дэлгүүр · `market` Зах |
| `transport` | `fuel` Түлш · `taxi` Такси · `transit` Нийтийн тээвэр · `repair` Засвар |
| `income` | `salary` Цалин · `loan` Зээл · `sidejob` Side job · `gift` Бэлэг/Буцаалт |
| `transfer` | `family` Гэр бүл · `friend` Найз · `savings` Хадгаламж руу |
| `subs` | `streaming` Streaming · `saas` Апп/SaaS · `membership` Гишүүнчлэл |
| `other` · `apparel` · `edu` · `leisure` | **(хоосон)** — дэд ангилалгүй нь ХЭВИЙН төлөв |

**Дүрмүүд:**
- ⚠️ **ДЭД АНГИЛАЛ ХЭЗЭЭ Ч АВТОМАТААР ОНООГДОХГҮЙ.** `matchByKeywords` дэд ангилал
  мэдэхгүй бөгөөд мэдэх ч ЁСГҮЙ. Гүйлгээнд дэд ангилал орох ЯГ ХОЁР зам:
  **(1)** таарсан learned override дээр бичигдсэн байх (`classify.js`), **(2)** хэрэглэгч
  `PATCH /:id/category`-д тодорхой илгээх. Keyword салаа ба орлогын салаа хоёул
  ҮРГЭЛЖ `subcategory: null`.
- **Хадгалалт:** DB-д **МОНГОЛ label** (ангиллынхтай ижил гэрээ). `id` нь зөвхөн
  config-д (болон хожмын bot payload-д) амьдарна.
- ⚠️ **ГЭРЭЭ: `subcategory` ҮРГЭЛЖ өөрийн `category`-д харьяалагдана.** Ангилал
  өөрчлөгдөхөд хуучин дэд ангилал хүчингүй болвол **NULL болж цэвэрлэгдэнэ**
  (`db.js`-ийн `_resolveSub`); хүчинтэй хэвээр бол хадгалагдана. Тиймээс
  «Тээвэр + Шүд» гэх ГАЖ хос үүсэх боломжгүй.
- **Валидатор `subcategoryValid()` нь FAIL-CLOSED** (applicability-гээс ЯЛГААТАЙ):
  танихгүй ангилал / дэд ангилалгүй ангилал / харьяалагдахгүй нэр → `false`.
  Fail-open байсан бол дурын утга DB-д орж гэрээ алдагдана.
- **Одоогийн байдал (Prompt 2):** дэд ангилал нь өгөгдөл ба API-аар л боломжтой —
  **клиентийн UI БАЙХГҮЙ** (bot-ын хоёр шатат урсгал, dashboard-ийн dropdown,
  аналитикийн drill-down бүгд **Prompt 3**). Тиймээс одоогоор БҮХ мөр NULL хэвээр.
- Аналитикийн нэгтгэл бүр `NULL` дэд ангиллыг ТЭВЧИНЭ (`by-category` нь урьдын
  адил ЗӨВХӨН `category`-гаар бүлэглэдэг — энэ фазад өөрчлөгдөөгүй).

### 8.1 Ангиллын ХАМААРАЛ (applicability) — аль ангилал аль төрлийн гүйлгээнд

`CATEGORY_APPLICABILITY` (`config/categories.js`) нь ангилал бүр ЯМАР төрлийн
гүйлгээнд утгатайг заана. Boolean БИШ, **олонлог** — учир нь зарим нь хоёуланд:

| Ангилал | Хамаарал | Яагаад |
|---|---|---|
| `Орлого` | **зөвхөн `income`** | Зарлагын мөрөнд утгагүй — энэ нь засварласан гол алдаа |
| `Шилжүүлэг & гэр бүл` | **`income` + `expense`** | Гэр бүлийн шилжүүлэг ХОЁР ТИЙШ явна (ээжид өгөх / ээжээс авах) |
| `Бусад` | **`income` + `expense`** | Хэрэглэгчийн ГАРААР сонгох гарц — автоматаар хэзээ ч оногдохгүй |
| үлдсэн **10** | зөвхөн `expense` | Хоол, тээвэр, хувцас, **эрүүл мэнд, орон сууц, аялал жуулчлал** г.м зөвхөн зарлага |

**Ганц предикат:** `isCategoryAllowedFor(category, type)` — гурван клиентийн picker
БА API-ийн баталгаажуулалт бүгд ЭНЭ функцээр шийднэ (дүрэм давхардуулахгүй).

- ⚠️ **FAIL-OPEN:** metadata-гүй ангилал → хоёуланд зөвшөөрнө. Шинэ ангилал нэмээд
  applicability бичихээ мартвал picker-үүдээс ЧИМЭЭГҮЙ алга болохгүй.
- `type` тодорхойгүй (`null`/танихгүй) → хязгаарлахгүй.
- **МИГРАЦ ХИЙГЭЭГҮЙ:** өмнө нь "хууль бус" хослолтой болсон мөрүүд (ж: `income` +
  `Тээвэр`) ХЭВЭЭР үлдэнэ. `catLabel/catEmoji/catHex` нь applicability харахгүй тул
  жагсаалтад хэвийн харагдана; зөвхөн ЗАСВАРЫН panel-д тухайн утга сонголтод
  байхгүй тул идэвхтэй товч харагдахгүй (шалгасан — §12).
- Override-ийн type-predicate нь ЭНД ОРООГҮЙ (`classify.js`-ийн override lookup
  type үл харна) — тусдаа ажил, schema өөрчлөлт шаардана.

---

## 9. Bot-ууд

### ★ Гурван клиентийн ИЖИЛ капабилити (parity)

Discord / Telegram / Website гурвуулан **ижил чадвартай**. Rendering нь клиент бүрт өөр
(Discord товч+modal, Telegram inline keyboard+дараалсан асуулт, Website expand панель),
харин **аль үйлдэл боломжтой, ямар талбар асуух вэ гэдэг ЛОГИК нь
[`config/transactionActions.js`](config/transactionActions.js) нэг эх сурвалжаас** гарна.

| Үйлдэл | Discord | Telegram | Website |
|---|---|---|---|
| Ангилал өгөх (pending) ба **дахин өөрчлөх** (classified) | ✅ | ✅ | ✅ |
| Талбар засах — POS→Газрын нэр / бусад→Шалтгаан | ✅ | ✅ | ✅ |
| Утга **устгах** | хоосон modal submit | `«-»` гэж бичих | талбарыг хоослох |
| `applyToAll` (learned override) | ✅ | ✅ | ✅ |
| `applyToAll` **default OFF + тодорхой баталгаажуулалт** | Тийм/Үгүй товч | Тийм/Үгүй товч | checkbox |
| **Ангилал нь гүйлгээний ТӨРЛӨӨР шүүгдэнэ (018)** | ✅ | ✅ | ✅ |

⚠️ **018 — ангиллын сонголт төрлөөр шүүгдэнэ.** Гурван клиент ЦӨМ `isCategoryAllowedFor()`
(★ `config/categories.js`)-оор шүүнэ: зарлаган мөрөнд **"Орлого" ГАРАХГҮЙ** (9 сонголт),
орлогын мөрөнд зөвхөн 3 (Орлого / Шилжүүлэг & гэр бүл / Бусад). Сервер тал ч мөн
шалгана (`PATCH /:id/category` → 400) — UI-д л байгаа хамгаалалт нь хамгаалалт БИШ.

⚠️ **`applyToAll` хэзээ ч автоматаар true болохгүй.** Хэрэглэгч `APPLY_TO_ALL_CONFIRM.question`
("Дараагийн бүх ижил мерчантад хэрэглэх үү?")-д тодорхой "Тийм" гэж хариулсан үед л override
үүснэ. Дан талбарын засвар (`PATCH /note`) override-д **ХЭЗЭЭ Ч** хүрэхгүй.

### Discord (`discord/`) — ЗӨВХӨН OWNER
- DB-г polling (эхлэхдээ одоогийн max id-ээс → хуучин flood мэдэгдэхгүй), `.bot-state.json`.
- classified → embed + "✏️ Ангилал засах" + "📝 <талбар> засах"; pending → embed +
  ангиллын товч (2×5) + "📝 <талбар> засах".
- **017: мэдэгдэлд ЦАГ.** Embed-ийн «Огноо» талбар нь `fmtDateTime(tx)` — `email_received_at`
  утгатай бол `2026-08-05 · 14:32` (ISO UTC → УБ), NULL бол **зөвхөн огноо**
  (хуурамч "00:00" ХЭЗЭЭ Ч гарахгүй). Хөрвүүлэлт нь дундын `config/txfields.js`-ийн
  `ubTimeLabel()` — Intl (`Asia/Ulaanbaatar`), ICU-гүй орчинд UTC+8 fallback.
- **★ ҮЛДЭГДЭЛ EMBED ДЭЭР (+ доод хязгаарын сэрэмжлүүлэг).** Embed-ийн Огноо/Төрөл/Данс
  эгнээний ДАРАА **«Үлдэгдэл»** inline талбар — `transactions.account_balance` (012),
  дүнгийн мөртэй ИЖИЛ формат (мянгатын тусгаарлагч + ₮). Дүрмүүд:
  · `account_balance` **NULL бол талбар ОГТ ГАРАХГҮЙ** — bot ХЭЗЭЭ Ч үлдэгдлийг
    тооцоолж/нөхөж бичихгүй (§13.5). `0` нь бодит утга тул ГАРНА.
  · **Доод хязгаарын сэрэмжлүүлэг** (`⚠️ 420,000₮ — доод хязгаар (500,000₮)-аас доош`)
    нь ГУРВУУЛАА биелсэн үед л: `user_settings.data.budgetFloor` нь **хязгаарлагдмал,
    эерэг тоо**, `account_balance < budgetFloor`, БА мөр нь owner-ийн **ХАМГИЙН СҮҮЛИЙН
    үлдэгдэлтэй мөр** (`account_balance IS NOT NULL`-ээс `txn_date DESC, id DESC` —
    `api/db.js`-ийн `_balanceAnchor`-той ИЖИЛ эрэмбэ).
  · Сүүлийн БИШ мөр → шошго **«Үлдэгдэл (тухайн үед)»**, дүн нь гарна, ⚠️ ГАРАХГҮЙ
    (хоцорсон/backfill мөрийн ТҮҮХЭН дүнгээр хуурамч дуугарахгүй).
  · `budgetFloor` тавиагүй / `0` / сөрөг / JSON эвдэрсэн / `user_settings` эсвэл
    `account_balance` байхгүй → сэрэмжлүүлэг ч, талбар ч гарахгүй, **unahгүй**
    (`prepareOptional()` нь prepare-ийн алдааг барьж `null` болгоно).
  · Хоёр нэмэлт уншилт (`budgetFloor`, сүүлийн үлдэгдэлтэй мөрийн id) нь **poll цикл
    тутамд НЭГ удаа** (мөр тутамд БИШ), засварын үед дахин уншигдана.
  · **Засварын парити:** `PATCH .../category`-ийн дараа `refreshStaleMessage()` нь
    embed-ийг ЯГ ижил опциотой дахин бүтээнэ → үлдэгдлийн талбар алдагдахгүй.
  · Бүтээлт нь `notify.js`-ийн **цэвэр** `buildEmbed(tx, { budgetFloor, isLatestBalance })`
    / `balanceField(tx, opts)` — discord.js-ийн сүлжээний дуудлагагүй тестлэгдэнэ.
  · Хүргэлт ӨӨРЧЛӨГДӨӨГҮЙ: хуучин/backfill гүйлгээ ердийн ганцаарчилсан embed-ээр
    хэвээр нийтлэгдэнэ (дарангуйлал/digest БАЙХГҮЙ).
- **Ангиллын урсгал:** товч/select → modal (талбар) → **applyToAll Тийм/Үгүй товч** →
  `PATCH .../category` → мессежийг edit. Утга нь customId 100 тэмдэгтэд багтахгүй тул
  `pendingConfirm` Map-д түр хадгална (restart-д алдагдвал "хугацаа дууссан" гэж эелдэг унана).
- **Талбарын урсгал:** `n` товч → modal (одоогийн утга default) → `PATCH .../note`.
- customId codec (`categories.js`): `c` pending товч · `m` pending modal · `e` ангилал засах ·
  `es` засварын select · `n` талбар засах · `nm` талбарын modal · `ay`/`an` applyToAll.
- **019: ангилал нь customId дотор ТОГТМОЛ id-ЭЭР** (`c|<txnId>|transport|0`) — массив дахь
  индекс БИШ. Задаргаа нь `categoryById()` → `config`-ийн `byId()` (Map). Танихгүй id
  (нислэг дунд байгаа ХУУЧИН индекс-payload) → `null` → «мэдэгдэл хуучирсан» гэж эелдэг
  унаж, мессежийг шинэ товчнуудаар сэргээнэ (**ХЭЗЭЭ Ч таамаглахгүй**).
- ⚠️ Polling query-д `WHERE user_id = owner` **ЗААВАЛ** — эс бөгөөс multi-tenant дор бусад
  хэрэглэгчийн гүйлгээ owner-ийн Discord-д алдагдана.

### Telegram (`telegram/`) — БҮХ ХЭРЭГЛЭГЧ (`@SanhuuchBot`)
- Ижил polling загвар + `telegram_links` JOIN → зөвхөн холбогдсон хэрэглэгчид.
- Linking: dashboard → 6 оронтой код (10 мин) → bot-д `/link <код>`.
- `requireLinked()` бүх handler-ийн эхний шалгалт — холбоогүй chat-д ЮУ Ч илгээхгүй.
- **State машин** (`pending` Map, chat бүрд нэг): `mode:'detail'` (ангилал сонгосны дараах
  талбарын текст хүлээж буй) → `mode:'confirm'` (applyToAll Тийм/Үгүй товч хүлээж буй) →
  `PATCH .../category`. Дан талбарын засварт `mode:'field'` → `PATCH .../note`.
- callback_data codec: `c` pending товч · `ec` **засварын ангиллын товч (stale-check-гүй —
  classified дахин засах нь хэвийн)** · `e` ангилал засах · `n` талбар засах ·
  `sk` алгасах/болих · `ay`/`an` applyToAll.
- **019: ангилал нь callback_data дотор ТОГТМОЛ id-ЭЭР** (`c|<txnId>|transport|0` = 21 байт,
  64-ийн хязгаарт тайван). Discord-тэй ИЖИЛ fail-safe: танихгүй id → `null` → «хуучирсан»
  хариу. `pending` Map-ийн `mode:'detail'` төлөв нь одоо `catIdx` БИШ `catId` хадгална.
- ⚠️ **`https.Agent({family:4})` ЗААВАЛ** — зарим сервер `api.telegram.org`-д IPv6 DNS
  буцаадаг ч route байхгүй → ETIMEDOUT.
- ⚠️ `bot.launch()`-ийн Promise bot зогсох хүртэл resolve хийхгүй (telegraf-ийн зан төлөв) —
  "эхэллээ" лог-ыг `bot.polling` шинжээр шалгаж бичнэ.
- **Эрхийн зааг:** bot нь `telegram_*` bookkeeping хүснэгтэд шууд бичиж БОЛНО;
  `transactions`/`category_overrides`-д **ХЭЗЭЭ Ч** шууд бичихгүй — зөвхөн JWT-тэй REST-ээр.

---

## 10. Deploy / ops

### 10.1 Хаана ажилладаг — **Railway** (2026-12-03-аас)

- **Нэг service:** `Finance-Priv` (project `superb-encouragement`, environment `production`,
  region Southeast Asia). Домейн `https://yourfinance.up.railway.app`.
- **Build:** repo-ийн [`Dockerfile`](Dockerfile) (multi-stage, `node:24-bookworm-slim`).
  Build stage-д `dashboard/` npm ci + build; **`config/`-г ЗААВАЛ хуулна** — dashboard-ийн
  source нь `../../../config/*.js`-г импортлодог. Runtime stage-д root/api/discord/telegram
  тус бүрд prod dep (4 газарт ӨӨР өөр `package-lock.json`), `tzdata`, `ENV TZ=Asia/Ulaanbaatar`,
  `pm2@5.4.3` global.
- **Процесс:** `ENTRYPOINT` = [`docker-entrypoint.sh`](docker-entrypoint.sh) →
  `pm2-runtime start ecosystem.config.cjs` → **ижил 4 процесс** (listener/api/discord/telegram).
  pm2 нь PID 1 тул аль нэг нь унавал pm2 дотроо дахин асаана; бүхэлдээ унавал Railway
  `restartPolicyType: ON_FAILURE` (max 10) дахин асаана.
- **Volume:** `finance-priv-volume` → `/data` (500 MB). **2 SQLite DB хоёулаа** тэнд:
  `/data/transactions.sqlite` (API/bot), `/data/listener.sqlite` (listener). Bot-ийн state ч
  тэнд: `/data/discord-state.json`, `/data/telegram-state.json`.
- **Port:** Railway variable `PORT=3000` **ба** домейны `targetPort=3000` хоёуланг хатуу
  тогтоосон (`api/config.js` нь `PORT`-ыг л уншина).

### 10.2 ⚠️ Орчны хувьсагчдыг ЯАЖ тавьдаг — `APP_ENV_BUNDLE_B64`

Railway-ийн service-level variable нь контейнерт **системийн env** болж ирдэг.
[`config/loadEnv.js`](config/loadEnv.js) нь `process.env[key] === undefined` үед л файлаас
бичдэг → **систем env ҮРГЭЛЖ дийлнэ**. Гэтэл `DB_PATH` нь root (`listener.sqlite`) ба
`api/.env` (`transactions.sqlite`) дээр **ӨӨР утгатай байх ЁСТОЙ**. Тиймээс:

> **Аппын тохиргоог service-level variable-аар ХЭЗЭЭ Ч бүү тавь.**
> Тэнд ЗӨВХӨН `PORT` ба `APP_ENV_BUNDLE_B64` хоёр байна.

`APP_ENV_BUNDLE_B64` = `.env` + `api/.env` хоёрыг агуулсан `tar.gz`-ийн base64.
Entrypoint нь түүнийг `/app`-д задалж (зөвхөн файлын **НЭРийг** логдоно), `chmod 600`
тавиад pm2-г асаана. Бундл БАЙХГҮЙ бол → **maintenance mode** (`sleep infinity`):
процесс эхлэхгүй, crash loop ч гарахгүй.

**Нэг env утга солих бүрэн дэс дараалал:**

1. Локал `.env` / `api/.env`-ээ засна (`D:\golomt-migration-backup\<TS>\aws\` дахь хуулбар
   нь live-тай ижил эх хувь).
2. ```bash
   node scripts/railway-env-bundle.mjs \
     --src <.env агуулсан фолдер> \
     --out <repo-гаас ГАДНА фолдер> \
     --domain yourfinance.up.railway.app
   ```
   Скрипт нь зам/URL-уудыг Railway-д тохируулж (`/data/...`, шинэ домейн) өөрчилсөн
   түлхүүрийн **НЭРийг** хэвлээд `app-env-bundle.tar.gz.b64` үүсгэнэ. `--out` нь repo
   дотор байвал скрипт өөрөө зогсоно.
3. `railway variables --service Finance-Priv --set "APP_ENV_BUNDLE_B64=<файлын агуулга>"`
   — утгыг shell хувьсагчид **файлаас уншиж** дамжуул, терминалд бүү хэвлэ.
4. Railway автоматаар redeploy хийнэ (§10.3-ийн тасалдал үйлчилнэ).

### 10.3 Код deploy

- `git push origin main` → Railway GitHub trigger → Docker build → шинэ deploy.
  Гараар: `railway up` ЭСВЭЛ Railway UI-аас Redeploy.
- ⚠️ **Zero-downtime БАЙХГҮЙ:** нэг volume хоёр container-д зэрэг mount болохгүй тул
  Railway хуучныг зогсоосны ДАРАА шинийг асаана → deploy бүрт **~30-60 сек тасалдал**.
  Тэр хугацаанд ирсэн и-мэйлийг listener дахин асахдаа **catch-up**-аар нөхнө.
- Dashboard-only өөрчлөлт ч ижил замаар — `scp dist` гэж байхаа БОЛЬСОН.
- **API + listener-ийг ХАМТ deploy хийх** шаардлага (шинэ API нь `userId`-гүй ingest-ийг
  400-аар reject хийдэг) нь Railway-д **автоматаар биелдэг** — хоёулаа нэг image-д.
- Лог: `railway logs --service Finance-Priv` (trial дээр 7 хоног хадгалагдана).

### 10.4 AWS EC2 — rollback-ийн зам (2026-12-03-аас STANDBY)

- AWS дээрх апп **хэвээр суусан**, pm2 нь **зогссон** (`pm2 stop all`, 2026-12-03 03:20 UTC).
  DuckDNS нь `golomt-fin.duckdns.org`-ыг **ХЭВЭЭР AWS рүү** чиглүүлж байна.
- **Rollback = 2 алхам, DNS хөндөхгүй:** (1) Railway-ээс `APP_ENV_BUNDLE_B64` variable-ыг
  УСТГА → maintenance mode, (2) AWS дээр `pm2 start all`.
- ⚠️ **AWS ба Railway-ийн listener/bot-ууд ЗЭРЭГ ажиллаж БОЛОХГҮЙ** — Telegram 409
  conflict, Discord давхар мэдэгдэл, Gmail давхар ingest болно.
- EC2 2026-12-09-д зогсох тул rollback-ийн цонх түүнээс өмнө.

### 10.5 Ops

- Ops мониторинг: `OPS_WEBHOOK_URL` (Discord webhook, owner-т) — шинэ хэрэглэгч бүртгэл,
  `gmail-reauth-needed`, `balance-parse-drift`, sustained 5xx, uncaughtException.
- Контейнерийн хязгаар (trial plan): **1 GB RAM / 2 vCPU**. ⚠️ pm2-ийн
  `max_memory_restart` нийлбэр нь яг 300+250+250+200 = **1000 MB** = контейнерийн хязгаар
  → pm2 аль нэгийг дахин асаахаас ӨМНӨ контейнер бүхэлдээ OOM болох **теоретик** эрсдэл.
  AWS дээрх бодит хэрэглээ ~259 MB байсан тул зай бий, гэхдээ ачаалал өсвөл
  `max_memory_restart`-ыг буулгах эсвэл plan өсгөх хэрэгтэй.
- ⚠️ **Volume backup trial дээр БАЙХГҮЙ** (`maxBackupsCount: 0`). Одоогийн баталгаа нь
  зөвхөн `D:\golomt-migration-backup\` дахь гарын хуулбар → backup стратеги нь
  нээлттэй ажил (§15).
- Дэлгэрэнгүй: [`deploy/DEPLOY_RUNBOOK.md`](deploy/DEPLOY_RUNBOOK.md),
  [`DEPLOYMENT.md`](DEPLOYMENT.md) (хоёулаа AWS-ийн түүхэн заавар ч агуулна).

---

## 11. Орчны хувьсагчид (зөвхөн НЭР)

**Root `.env`** (listener): `GMAIL_USER`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`GMAIL_REFRESH_TOKEN`, `GMAIL_GOOGLE_CLIENT_ID`, `GMAIL_GOOGLE_CLIENT_SECRET`, `API_DB_PATH`,
`TOKEN_ENC_KEY`, `ACCOUNTS_POLL_SECONDS`, `OAUTH_REDIRECT_URI`, `BANK_SENDER`, `IMAP_MAILBOX`,
`WEBSITE_API_URL`, `WEBSITE_API_KEY`, `WEBSITE_HMAC_SECRET`, `DB_PATH`, `TOKEN_REFRESH_MINUTES`,
`HEARTBEAT_SECONDS`, `IDLE_WARN_MINUTES`, `PUSH_MAX_RETRIES`, `LOG_LEVEL`, `OPS_WEBHOOK_URL`,
`OPS_PROCESS_NAME`, `DISCORD_BOT_TOKEN`, `DISCORD_CHANNEL_ID`, `TELEGRAM_BOT_TOKEN`,
`JWT_SECRET`, `DASHBOARD_PUBLIC_URL`

**`api/.env`:** `PORT`, `LISTENER_API_KEY`, `LISTENER_HMAC_SECRET`, `DB_PATH`,
`RATE_LIMIT_WINDOW_SECONDS`, `RATE_LIMIT_MAX`, `BODY_LIMIT`, `PENDING_AUTO_CLASSIFY_DAYS`,
`LOG_LEVEL`, `OPS_WEBHOOK_URL`, `OPS_PROCESS_NAME`, `DASHBOARD_USER`, `DASHBOARD_PASSWORD`,
`JWT_SECRET`, `TOKEN_ENC_KEY`, `GMAIL_GOOGLE_CLIENT_ID/SECRET`, `LOGIN_GOOGLE_CLIENT_ID/SECRET`,
`LOGIN_OAUTH_REDIRECT_URI`, `GOOGLE_ALLOWED_EMAILS`, `AUTH_OPEN_SIGNUP`, `DASHBOARD_BASE_URL`,
`AUTH_LOCAL_ENABLED`, `AI_CATEGORIZATION_ENABLED`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`

**ИЖИЛ байх ЁСТОЙ хосууд:** `TOKEN_ENC_KEY` (root ↔ api), `JWT_SECRET` (root ↔ api ↔ telegram),
`WEBSITE_API_KEY` (root) ↔ `LISTENER_API_KEY` (api), `GMAIL_GOOGLE_CLIENT_ID` (root ↔ api).

**Railway service-level variable (ЗӨВХӨН 2):** `PORT`, `APP_ENV_BUNDLE_B64` (§10.2).
Бусдыг тэнд тавих нь `loadEnv`-ийн дарааллыг эвдэнэ.

**Railway-д бундлаар дарагддаг зам/URL түлхүүрүүд:** root — `DB_PATH`, `API_DB_PATH`,
`DISCORD_DB_PATH`, `TELEGRAM_DB_PATH`, `DISCORD_STATE_PATH`, `TELEGRAM_STATE_PATH`,
`DASHBOARD_PUBLIC_URL`; `api/.env` — `DB_PATH`, `LOGIN_OAUTH_REDIRECT_URI`.
⚠️ Харин `OAUTH_REDIRECT_URI` (root) нь **desktop client-ийн loopback** (`localhost:53682`)
тул ХЭВЭЭР, `WEBSITE_API_URL` нь контейнер дотор `localhost:3000` тул ХЭВЭЭР.

---

## 12. Тест (нийт **486**, бүгд `node --test`)

⚠️ Root дээрх `npm test` (= `node --test`) нь **recursive** тул доорх БҮХ багцыг
(api/telegram/discord/dashboard оруулаад) нэг дор ажиллуулж **486** гэж мэдээлдэг.
Багц бүрийг тусад нь ажиллуулах командыг баруун баганад бичив.
⚠️ Git Bash дээр `node --test test/` нь заримдаа "MODULE_NOT_FOUND" өгдөг —
`node --test test/*.test.js` гэж glob-оор бичвэл найдвартай.
⚠️ **486 гэдэг тоо нь `golomt 15`-ыг (§14-ийн загварын guard-ийн 3 тест)
оруулсан.** Тэр guard-ийн КОД (`src/parsers/golomt.js`, `src/index.js`,
`test/golomt.test.js`) нь энэ commit-д ОРООГҮЙ — тусдаа commit-оор ирнэ.
Зөвхөн энэ commit-ийн модоор ажиллуулбал `golomt 12` → нийт **483**.

| Багц | Тоо | Ажиллуулах |
|---|---|---|
| API | **277** (api 12, auto-classify 3, balance-history 18, balance 6, **by-category-drilldown 9**, budget-status 12, budget 8, category-applicability 11, **currency-settings 15**, dashboard 17, debt-ledger 19, debt-repayment 26, email-received-at 6, gmail-auth 12, google-auth 11, google-provider 3, manual-savings 16, partial-exclusion 12, projects 20, subcategory 18, telegram 6, token-crypto 7, travel-category 10) | `cd api && npm test` |
| Дундын (`test/`) | **105** (golomt 15, categorize 10, shared 4, transactionActions 7, emailReceivedAt 5, categoryApplicability 9, categoryStableId 6, categoryButtonId 6, subcategories 11, **travelCategory 10**, **travelDryrun 4**, **currency 18**) | `node --test test/*.test.js` |
| Listener модуль | **12** (accounts 4, manager 4, balanceAlert 4) | `node --test src/*.test.js` |
| Telegram | **23** (db 10, isolation 2, category-filter 6, **travel-picker 5**) | `cd telegram && npm test` |
| Dashboard цэвэр логик | **37** (budget **17**, debt 20) | `node --test dashboard/src/lib/*.test.js` |
| Discord | **32** (categories 6, notify 3, category-filter 7, balance 12, **travel-picker 4**) | `cd discord && npm test` |

**022-ийн тестүүд (38 шинэ, 2026-12-01 — валютын модель):**
`test/currency.test.js` (18) — `CURRENCIES`/тэмдгийн гэрээ, `isCurrency` **fail-closed**
(`'mnt'`, `'constructor'`, тоо → false), `rateFor`, **`toMnt`: MNT нь дүнг
ХӨНДӨХГҮЙ (ханшгүй ч)**, USD/EUR үржүүлэл + бөөрөнхийлөлт, ★ **ханш дутуу/0/өөр
валютын ханш → `null` (0 БИШ)**, `Number(null)===0` урхи, танихгүй валют → null;
`fromMnt` урвуу + round-trip; `normalizeSubscription` (legacy→USD, currency
дутуу→MNT, танихгүй валют→MNT, **идемпотент**, дүнгүй→`amount:null`, object
биш→null) · `api/test/currency-settings.test.js` (15) — ★ **хуучин
`{amountUsd}` нь GET дээр normalize болж, ХАДГАЛАГДСАН JSON нь хуучин ЧИГЭЭРЭЭ
үлдэнэ** (`_raw`-аар шалгасан: bulk UPDATE БАЙХГҮЙ), ★ **тэр normalize нь
`/budget-status`-ийн `totalSpend`/`byCategory`-г ӨӨРЧЛӨХГҮЙ** (бодит зарлагатай,
тэг биш суурь дээр), MNT 1:1 (ханшаас үл хамаарна), EUR нь `eurMnt`-ийг (usdMnt-ийг
БИШ), ★ **танихгүй валют (`GBP`/`mnt`/`''`/тоо/null) → 400 ба тохиргоо
ХӨНДӨГДӨХГҮЙ**, `amount`+`amountUsd` зэрэг → 400, дүнгүй → 400, `amountUsd`+`currency`
→ 400, `.strict()` ХЭВЭЭР, сөрөг дүн → 400, per-user isolation ·
`dashboard/src/lib/budget.test.js` (+5) — MNT marker 1:1 (ханшгүй тохиргоонд ч),
EUR нь `eurMnt`-ээр, хуучин `amountUsd` marker USD болж уншигдана,
★ **ханш дутуу → `amountMnt === null`, 0 БИШ** (хуучин алдааны түгжээ),
холимог валютын цикл нийлбэр.

**«Аялал жуулчлал»-ын тестүүд (33 шинэ, 2026-11-30):**
`test/travelCategory.test.js` (10) — ТӨГСГӨЛД нэмэгдсэн эсэх, id/emoji/hex-ийн
гэрээ, hex нь БҮХ ангиллаас ялгаатай, **`CATEGORY_RULES`-д бичлэг ОГТ БАЙХГҮЙ**,
17 аялалын мерчант keyword-оор ТААРАХГҮЙ, «Тээвэр»-ийн keyword ХЭВЭЭР,
өргөн токены урхи (`HAIRTAI`/`ZAIRM`/`АВТО ЗАСВАР`) ·
`api/test/travel-category.test.js` (10) — `/api/categories` (★ **гэрээ нь НЭРИЙН
массив хэвээр**), ingest → `pending_review`, PATCH + `applyToAll` → override →
**дараагийн ижил мерчант АВТО**, орлогод 400, дэд ангилалд 400, budget
allocation + `budget-status.byCategory`, **схем хөндөөгүй** ·
`discord/test/travel-picker.test.js` (4) + `telegram/travel-picker.test.js` (5) —
эгнээ ≤5 / товч ≤25, `callback_data` ≤64 байт, customId ≤100, ТОГТМОЛ id,
орлогод гарахгүй, **POS/POS биш modal урсгал ӨӨРЧЛӨГДӨӨГҮЙ** ·
`test/travelDryrun.test.js` (4) — **dry-run скриптийн ТЭГ БИЧИЛТ**.

**021-ийн тестүүд (9 шинэ, 2026-12-01):** `api/test/by-category-drilldown.test.js` —
★ **drill-down-ийн цэвэр нийлбэр ба мөрийн тоо нь `by-category`-ийн хувинтай ЯГ
ТЭНЦЭНЭ** (хэсэгчилсэн хасалт оруулаад), ★ **сарын БҮХ хувин нэг бүрчлэн тэнцэж,
нийлбэр нь `totalExpense`-тэй таарна** (predicate давхардахаас хамгаалах цорын
ганц түгжээ), БҮРЭН хасагдсан / төслийн / орлогын / `txn_date` NULL мөр
ОРОХГҮЙ, `'Ангилаагүй'` хувин нь `category IS NULL` БА `status='pending_review'`
хоёуланг агуулж тэдгээр нь ангилалдаа ОРОХГҮЙ, ★ **per-user isolation**,
талбарын гэрээ + эрэмбэ (шинэ нь дээр), валидаци (буруу `month`/дутуу
`category` → 400, танихгүй ангилал → хоосон), токенгүй → 401.

Загвар: API тестүүд жинхэнэ `createApp()`-г `:memory:` DB дээр ачаалж, HTTP түвшинд шалгана
(mock биш). Цэвэр логик (budgetCycle, balanceHistory, budget.js, manager.js,
transactionActions.js) нь dependency-injected/цэвэр тул тусад нь тестлэгддэг.

`dashboard.test.js`-ийн ангиллын гэрээний тестүүд: `applyToAll:true` → override +
олон мөр · **`applyToAll`-гүй `merchantPlace`/`note` → override ҮҮСЭХГҮЙ, зөвхөн ганц мөр** ·
`/note`-ийн "байгаа талбарыг л шинэчилнэ, `''` → NULL, хоосон body → 400" семантик.

`debt-ledger.test.js`-ийн ★ гол баталгаанууд: **хасагдсан гүйлгээ `by-category`/`summary`/
`monthly`/`budget-status`-аас алга болох ч `/balance` БА `balance-history`-д хэвээр** ·
`transactions` жагсаалтаас алга болохгүй (буцааж асаах боломж) · холбох→хасалт,
settle+орлого холбох→орлогын хасалт, re-open→буцаалт · **"өөр бичлэг лавлаж байвал
ЗӨВХӨН тэр бичлэгийн хувь хэмжээ чөлөөлөгдөнө"** (016-д дүнгээр шинэчлэгдсэн) ·
cross-user унших/засах/холбох бүгд татгалзагдана.

`partial-exclusion.test.js` (016) ★: **файл DB дээр миграц идемпотент + backfill зөв**
(015-ын төлөвийг сэргээж шалгадаг) · **бүрэн хасалт 4 query-д БҮГДЭД нь 015-тай ЯГ ижил
үр дүн** (backward-compat, `count` хүртэл) · **хэсэгчилсэн: 90к-аас 55к → ангилал 45к,
`/balance` БА `/balance-history` `deepEqual`-ээр ЯГ ТАГ хэвээр, жагсаалтад 90к** ·
**олон бичлэг 30к+25к=55к, нэгийг салгахад 30к ҮЛДЭНЭ** · `exclusionShare` override ·
хэтрүүлэх → 400 + rollback (бичлэг ч үүсэхгүй), ангиллын дүн сөрөг болохгүй ·
DB trigger/CHECK ч хэтрэлт/сөрөг дүнг зөвшөөрөхгүй · валют зөрөх холбоос → 400 ·
isolation · **бодит "хуваасан хоол" хувилбар** (90к → Болд 30к + Гана 25к → цэвэр 35к →
Гана салахад 60к, үлдэгдэл хоёуланд нь хөндөгдөөгүй).

`debt-repayment.test.js` (019, 26) ★: **50,000 зээлүүлээд 20,000 буцаахад үлдэгдэл
30,000 болж, эх мөрийн `amount` ЗАСАГДАХГҮЙ, түүхэнд ХОЁУЛАА харагдана** · олон удаагийн
буцаалт хуримтлагдана · бүтэн буцаалт → `balances`-аас бүрмөсөн гарна · `i_borrowed`
чиглэлд ч ажиллана · `OVER_REPAYMENT`/`ALREADY_SETTLED`/`NOT_AN_ENTRY` → 400 + rollback ·
**хаах нь буцаалтууд руугаа дамжиж СӨРӨГ үлдэгдэл үүсэхгүй**, re-open-д үлдэгдэл ЯГ
хэвээр сэргэнэ · буцаалтгүй бичлэгийн хаах/нээх 015-тай ЯГ ижил · **холбосон буцаалт →
`/summary` БА `/analytics/by-category`-ийн `totalIncome`-оос гарч, `manually_edited=1`** ·
бэлэн (холбоосгүй) буцаалт бүрэн хүчинтэй · валют зөрөх холбоос → 400, EUR өр MNT-ээр
цэвэршихгүй · **устгахад хасалт буцна; ӨӨР бичлэг лавлаж байвал түүний хувь ҮЛДЭНЭ
(reference count, хоёр салаа хоёулаа)** · un-link → хасалт буцна ч netting хэвээр ·
эх бичлэг устахад буцаалтууд ХАМТ устана (өнчин үлдэхгүй) ·
**★★ `/balance-history` нь холбосон буцаалтын өмнө/дараа БАЙТ ТУТМАА ИЖИЛ** (`res.text()`-ээр
задлаагүй харьцуулна) + `/balance` `deepEqual` · хасагдсан орлого гүйлгээний жагсаалтад
бүтэн дүнгээрээ хэвээр · cross-user буцаалт → 404, бусдын гүйлгээ рүү холбох → 400.

`emailReceivedAt.test.js` + `email-received-at.test.js` + `discord/test/notify.test.js`
(017): жинхэнэ `simpleParser`-ээр имэйл задалж `Date:` header → ISO UTC · header
**байхгүй** имэйл → `null` (одоогийн цагаар нөхөхгүй, throw ч хийхгүй) · push payload-д
`emailReceivedAt` орсон бөгөөд `date` нь ОГНОО хэвээр · миграц additive/идемпотент,
хуучин мөр NULL хэвээр · POST → GET (жагсаалт ба `/:id`) хоёуланд буцна · `emailReceivedAt`-гүй
(хуучин listener) push → 201 · ISO биш string → 400 · two-user isolation ·
Discord embed-д NULL үед цаг нэмэхгүй, утгатай үед УБ HH:mm (шөнө дунд давсан кейс).

`categoryApplicability.test.js` + `api/test/category-applicability.test.js`
+ `discord|telegram/…/category-filter.test.js` (018) ★: `isCategoryAllowedFor` — Орлого
зөвхөн income · Шилжүүлэг/Бусад хоёуланд · 7 нь зөвхөн expense · **танихгүй ангилал
fail-open** · type тодорхойгүй үед хязгаарлахгүй · `categoriesFor` дараалал хадгална
(expense 9 / income 3) · builder-ийн бодит гаралт дээр шошго =
задарсан ангилал (Discord ба Telegram, `c`/`ec` хоёул) · эгнээнд ≤5 товч, хоосон
эгнээгүй · `type`-гүй хуучин дуудлага → 10
товч (fail-open) · **сервер backstop:** зарлага+Орлого → 400 (мөр хөндөгдөхгүй,
override ч үүсэхгүй), орлого+Тээвэр → 400, хоёуланд тохирох → 200, `/overrides`-д
зөвхөн орлогын ангилал → 400 · `GET /api/categories` **10-аа буцаасан хэвээр**.

`categoryStableId.test.js` + `categoryButtonId.test.js` (019, өмнөх
`categoryButtonIndex.test.js`-ийг ОРЛОВ) ★: ангилал бүр давхардаагүй тогтмол id-тай ·
id нь **≤12 тэмдэгт, `^[a-z][a-z0-9_]*$`, ЦЭВЭР ТОО БИШ** (fail-safe-ийн үндэс) ·
id↔ангилал round-trip · `byId` нь **хуучин индекс ('0'…'99'), prototype түлхүүр
('constructor'/'__proto__'), тоон утга, том үсэг** бүхэнд `null` · **★ CATEGORIES-ийг
газар дээр нь УРВУУЛЖ, дунд нь шинэ ангилал ОРУУЛСАН ч id бүр ИЖИЛ ангилал руугаа
бууна** (энэ refactor-ийн бүх утга учир) · Discord customId ≤100 тэмдэгт / Telegram
callback_data ≤64 БАЙТ · **хуучин индекс-payload `c|123|4|1` → `categoryById()` = null**
(Discord `c`/`m`, Telegram `c`/`ec` бүгдэд) · хоёр bot ИЖИЛ id орон зайг ашиглана.

`subcategories.test.js` + `api/test/subcategory.test.js` (018) ★: шинэ 2 ангилал
ТӨГСГӨЛД нэмэгдсэн, хуучин 10-ын эрэмбэ хөдлөөгүй · шинэ 2 нь **ЗӨВХӨН ЗАРЛАГА**
(`isCategoryAllowedFor` БА бодит picker гаралт хоёуланд — орлогын жагсаалт 3 хэвээр) ·
таксономийн seed бүрэн таарна · **дэд ангилалгүй ангилал → ХООСОН массив** (танихгүй
эцэг ч мөн адил, throw БИШ) · `subcategoryValid` **FAIL-CLOSED** (өөр эцгийн дэд
ангилал / дэд ангилалгүй ангилал / хоосон / label-ийн оронд id → бүгд `false`) ·
эцэг өөр бол ижил id зэрэгцэн орших боломжтой · `subcategoriesFor` ХУУЛБАР буцаана.
**API талд:** ★ **файл DB дээр миграц идемпотент (2 удаа reload) + backfill БАЙХГҮЙ**
(хуучин мөр ба override хоёул NULL хэвээр) · ingest дэд ангилалгүй → NULL ·
★ **keyword-аар ангилагдсан гүйлгээ дэд ангилал ХЭЗЭЭ Ч авахгүй** (`cafe` → Гадуур
хооллолт, subcategory NULL) · орлогын авто-ангилал ч мөн адил · PATCH хүчинтэй →
хадгална · ★ **харьяалагдахгүй → 400, мөр ХӨНДӨГДӨХГҮЙ** (`status`/`manually_edited`
ч хэвээр) · дэд ангилалгүй ангилалд → 400 · татгалзсан хүсэлт **override үүсгэхгүй** ·
★ **applyToAll → override-д бичигдэж, ДАРААГИЙН ижил мерчант ХОЁУЛАНГ нь авна** ·
хуучин (дэд ангилалгүй) override → NULL, зан төлөв хэвээр · ★ **ангилал солиход
өнчирсөн дэд ангилал ЦЭВЭРЛЭГДЭНЭ**, ижил ангилалд хадгалагдана · `manually_edited=1`
мөр sweep-д хөндөгдөхгүй · cross-user PATCH → 404 · `summary`/`monthly`/`by-category`
бүгд NULL-тэй ажиллана.
`discord/test/category-filter.test.js`-д нэмэгдсэн ★: **12 ангилал дээр ч мессежийн
эгнээ ≤5, товч ≤25** (зарлага = 3 ангиллын эгнээ + 1 талбарын эгнээ = 4; нөөц 1 эгнээ).

`scripts/category-id.verify.mjs` (019, ops verify — `npm test`-д ОРООГҮЙ): жинхэнэ
`createApp()` + `:memory:` DB дээр **pending → БОДИТ товч → payload задаргаа →
`PATCH /:id/category` → DB-д бичигдсэн утга** гэсэн бүтэн гинжийг шалгана. Гол баталгаа:
**товчны ШОШГО = DB-д бичигдсэн ангилал** (9 зарлагын ангилал бүрд), modal дамжсаны
дараа ч ижил, орлогын мөрд шүүсэн жагсаалтын байрлал ≠ id, ба **хуучин payload дээр
PATCH огт дуудагдахгүй → мөр `pending_review` хэвээр, override ч үүсэхгүй**.

---

## 13. Код бичих конвенцууд (шинэ код нэмэхэд ЗААВАЛ дагах)

1. **Per-user isolation** — query бүр `req.userId`-аар. Machine push-д `userId` заавал.
2. **Route загвар** — `createXRouter({ db, ... })` factory, хариу `{status:'ok', ...}`.
3. **Санхүүгийн бичилтийн эрх** — bot-ууд `transactions`/`category_overrides`-д ШУУД
   бичихгүй, зөвхөн authenticated API-аар. (`manual_ledger_entries` нь ЗОРИУД үл хамаарна.)
4. **Миграцыг зөвхөн `api/db.js` удирдана** — listener/bot нь schema байхгүй бол graceful
   хоосон буцаана, ХЭЗЭЭ Ч `ALTER TABLE` хийхгүй.
5. **Хуурамч тоо гаргахгүй** — мэдээлэл байхгүй бол `null` / `available:false`. Кодод
   санхүүгийн дүн хатуу бичигдэхгүй (repo нэг үе public байсан).
6. **`manually_edited=1` мөрийг pipeline дахин parse/categorize хийхгүй.**
7. **Комментууд монголоор** — файл бүрийн толгойд зорилго + gotcha тайлбарлана.
8. **Responsive** — олон элементтэй мөр `flex-col`→`sm:flex-row`, atomic string
   `whitespace-nowrap`, текст ≥13px, 360px өргөнд хэвтээ scroll гарахгүй.
9. **Дундын логик `config/`-д** — parser болон API давхардуулж бичихгүй.
10. **Клиентийн капабилити зөвхөн `config/transactionActions.js`-ээс** — "ямар үйлдэл
    боломжтой", "POS уу, энгийн үү → ямар талбар асуух", "`applyToAll` дэмжигдэх эсэх"-ийг
    Discord/Telegram/Dashboard **өөрсдөө шийдэхгүй**. Шинэ клиент/урсгал нэмэхдээ
    `availableActions()` / `detailFieldFor()`-г дуудна; `is_pos` шалгалт, `merchantPlace`
    vs `note` сонголтыг клиент дотор хатуу бичихийг ХОРИГЛОНО. Модульд UI/browser/Node-only
    хамаарал (fs, process.env, window) оруулахгүй — цэвэр функц хэвээр.
11. **`applyToAll` = default OFF, ТОДОРХОЙ баталгаажуулалттай** — гурван клиент дээр ижил.
    Шинэ бичих урсгал нэмэхдээ `applyToAll`-ыг hardcode `true` болгохгүй; баталгаажуулалтын
    текстийг `APPLY_TO_ALL_CONFIRM`-ээс авна.
12. **★ Ангиллыг ХЭЗЭЭ Ч БАЙРЛАЛААР бүү дамжуул (019).** Client ↔ client хооронд явах
    ямар ч payload (Discord `customId`, Telegram `callback_data`, ирээдүйн deep-link,
    кэш, түр төлөв) ангиллыг **ТОГТМОЛ id-ЭЭР** кодлоно — `CATEGORIES` дахь индексээр
    БИШ. Задлахдаа **зөвхөн `byId()`** (эсвэл bot-ын `categoryById()`) — массив руу
    индекслэх fallback бичихийг **ХОРИГЛОНО**. Танихгүй id → **эелдэг унана**
    ("мэдэгдэл хуучирсан"), ХЭЗЭЭ Ч таамаглахгүй: буруу таамаг нь `applyToAll`-аар
    мерчантын БҮХ түүхэнд тарна. Шинэ ангилал нэмэхдээ `CATEGORY_META`-д **шинэ**
    id өгнө (хуучныг дахин ашиглахгүй), id нь богино ASCII ба **цэвэр тоо БИШ**
    (энэ нь хуучин индекс-payload-ыг ялгах чадварын үндэс). DB-д хадгалагдах утга нь
    ӨМНӨХ ЧИГЭЭР ангиллын **НЭР** — id нь зөвхөн payload-ын кодлол.
13. **★ Дэд ангилал АВТОМАТААР оногдохгүй (018).** Шинэ ангилагч/дүрэм/AI салаа
    нэмэхдээ `subcategory`-г ХЭЗЭЭ Ч таамаглаж бүү бич — зөвхөн (1) таарсан learned
    override, (2) хэрэглэгчийн тодорхой PATCH хоёр л эх сурвалж. `matchByKeywords`-д
    дэд ангиллын логик оруулахыг **ХОРИГЛОНО**. Дэд ангилал бичих бүх зам
    `subcategoryValid()`-ээр (★ **fail-closed**) шалгагдана, тэр нь `config/
    categories.js`-д. Мөрийн `subcategory` нь ҮРГЭЛЖ өөрийн `category`-д
    харьяалагдана: ангилал өөрчлөгдөхөд өнчирсөн утга NULL болно (§8.0).

---

## 14. ⚠️ Мэдэгдэж буй gotcha

| Асуудал | Тайлбар |
|---|---|
| Google "Testing" mode | refresh token ~7 хоногт хүчингүй болж болзошгүй → `reauth_needed` → Settings-ээс дахин холбоно |
| `redirect_uri_mismatch` | Desktop-type client-ийг Web урсгалд ашигласнаас. Шийдэл: зөв төрлийн шинэ client (§7.2) |
| `unauthorized_client` refresh дээр | Token-ыг олгосон client-ээр л сэргээх ёстой → `gmail_oauth_client` |
| `git pull --ff-only` серверт | Commit хийгээгүй локал өөрчлөлт байвал abort. **(AWS-ийн үеийн — Railway-д git pull хийдэггүй)** |
| Node хувилбар | **22.5+ ЗААВАЛ** (`node:sqlite`). AWS дээр Node 24; Railway image нь `node:24-bookworm-slim` |
| Timezone | `balanceHistory.js` UTC+8-г ХАТУУ ашиглана; `budgetCycle.js` нь процессийн `Asia/Ulaanbaatar` тохиргоонд найддаг. Railway-д `Dockerfile`-ийн `tzdata` + `ENV TZ=Asia/Ulaanbaatar` үүнийг хангана — тэр хоёрыг УСТГАХГҮЙ |
| Rate limiter | In-memory — олон instance/cluster-т Redis рүү шилжих хэрэгтэй болно |
| Root `golomt.js` | Repo-ийн үндэст байгаа `golomt.js` нь **хуучин, ашиглагдахгүй хуулбар** (зөвхөн EASYINFO загварыг мэднэ). Бодит parser бол [`src/parsers/golomt.js`](src/parsers/golomt.js) (5 загвар). Ямар ч код үүнийг импортлодоггүй — цэвэрлэх боломжтой |
| Google Sheets | Хуучин баримтад дурдагддаг ч ашиглагдахгүй. Бодит storage бол SQLite. (Python legacy файлууд одоо repo-д БАЙХГҮЙ) |
| ⚠️ **Хасалт = ЗӨВХӨН шинжилгээ** | Найзын билетийг картаараа авахад мөнгө **бодитоор** дансаас гардаг тул `balance`/`balance-history`-д **ЗААВАЛ** тоологдоно; зөвхөн "Тээвэр 600% хэтэрсэн" гэх ангиллын гажуудлыг арилгахаар төсөв/шинжилгээнээс хасагдана. Шинэ analytics query нэмэхдээ **`NET_AMOUNT` (`amount - COALESCE(excluded_amount,0)`) + `AND excluded_from_budget = 0`** хоёуланг бичихээ бүү мартаарай; эсрэгээр **үлдэгдлийн** query-д ХЭЗЭЭ Ч бүү нэм (тэнд ҮРГЭЛЖ бүтэн `amount`). `buildWhere(userId, {budgetOnly:true})` нь шүүлтийг өгнө — `listTransactions` түүнийг ЗОРИУД дамжуулдаггүй, **бас net хийдэггүй** (хэрэглэгч бүтэн гүйлгээгээ хараад удирдах ёстой) |
| ⚠️ **016: шүүлт БИШ, ЦЭВЭР НИЙЛБЭР** | 4 query (`getSummary`/`getMonthly`/`getByCategory`/`getCycleSpend`) нь одоо мөрийг хаядаггүй, **`amount − excluded_amount`-ыг нийлбэрлэдэг**. `excluded_from_budget = 0` шүүлт нь ҮЛДСЭН — БҮРЭН хасагдсан мөр (цэвэр дүн нь аль хэдийн 0) `count`/бүлэгт орж 015-ын зан төлөвийг эвдэхээс сэргийлнэ. Хэсэгчилсэн мөр шүүгдэхгүй, зөвхөн дүн нь багасна. Хоёрын **аль нэгийг** орхивол тоо чимээгүй гажина |
| ⚠️ **016: олон бичлэг — ДАХИН ТООЦООЛ** | Гүйлгээний `excluded_amount` = холбогдсон БҮХ өрийн бичлэгийн `exclusionShare ?? amount`-ын нийлбэр. Холбоос/дүн өөрчлөгдөх бүрд `recomputeTransactionExclusion()` нь лавлагаануудаас **шинээр** тооцоолно (тоолуур нэмэгдүүлэх/хасах БИШ → retry, давхар дуудалт, хэсэгчилсэн бүтэлгүйтэлд ч зөв). Нэг бичлэг салахад бусдын хувь хэмжээг **ХЭЗЭЭ Ч 0 болгож бүү цэвэрлэ**. Хэтрэлт/валют зөрөлт → `ExclusionError` → транзакц бүхэлдээ rollback → route 400 |
| ⚠️ **018: ангиллын picker нь ТӨРЛӨӨР шүүгддэг** | Ангиллын сонголт бүр (Dashboard `RowPanel` + `ConfirmModal`, Discord товч/select, Telegram keyboard) `isCategoryAllowedFor(category, row.type)`-оор шүүгдэнэ. Шинэ picker/клиент нэмэхдээ **бүтэн `CATEGORIES`-г шууд рендерлэхийг ХОРИГЛОНО** — `categoriesFor(type)` (нэрээр кодлодог UI) эсвэл `listCategoriesWithIdFor(type)` (payload-д id кодлодог bot) ашиглана. Сервер тал ч шалгана (`PATCH /:id/category` → 400) |
| ✅ **018: BOT-ЫН ИНДЕКСИЙН УРХИ — ШИЙДЭГДСЭН (019)** | **Байхаа больсон.** Өмнө нь Discord/Telegram ангиллыг customId/`callback_data` дотор **массив дахь ИНДЕКСЭЭР** дамжуулдаг байсан тул `CATEGORIES`-ийн дараалал өөрчлөгдөх/дунд нь ангилал нэмэх бүрд товч бүр чимээгүй **БУРУУ ангилал** илгээх эрсдэлтэй байв. 019-д индекс кодлол **бүрмөсөн устгагдаж**, ТОГТМОЛ id (`transport`, `dining` …) болов; `listCategoriesWithIndexFor()`/`categoryByIndex()`/`indexOfCategory()` устсан. Одоо дараалал өөрчлөх нь **аюулгүй** (§13.12 нь дүрмийг тогтоов, `test/categoryStableId.test.js` нь массивыг урвуулж/дунд нь ангилал нэмж түгжсэн). Үлдсэн ганц анхаарах зүйл: эгнээ таслах давталтыг **шүүсэн** жагсаалтын уртаар бич (`CATEGORIES.length` БИШ) — энэ нь зөвхөн харагдацын алдаа |
| ⚠️ **019: ТОГТМОЛ id нь ГЭРЭЭ — бүү сольж/дахин ашигла** | `CATEGORY_META[c].id` нь client-д ИЛГЭЭГДСЭН мэдэгдлүүд дотор амьдардаг. Id-г **өөрчлөх** → тэр ангиллын хуучин товчнууд "хуучирсан" болно (аюулгүй ч эвгүй); id-г **дахин ашиглах** (өөр ангилалд өгөх) → нислэг дунд байгаа товч **БУРУУ ангилал** бичих цорын ганц зам — тиймээс ХЭЗЭЭ Ч бүү хий. Id нь **цэвэр тоо байж болохгүй**: хуучин индекс-payload-ыг ялгах чадвар яг үүн дээр тогтдог. Дутуу/давхардсан id → модуль ачаалахад throw (тестээр баригдана) |
| ⚠️ **018: хуучин "хууль бус" мөрүүд** | Applicability нэмэгдэхээс ӨМНӨ үүссэн зөрчилтэй мөр (ж: `income` + `Тээвэр`) **ХЭВЭЭР үлдэнэ — миграц хийгээгүй** (зориуд). `catLabel/catEmoji/catHex` нь applicability үл харах тул жагсаалтад хэвийн харагдана. Ганц ялгаа: засварын panel-д тухайн утга сонголтын жагсаалтад байхгүй тул **идэвхтэй товч харагдахгүй** — хэрэглэгч зөвшөөрөгдсөн утга сонгож л засна |
| ⚠️ **Override нь ЗӨВХӨН ingest дээр, тэр ч дутуу** | `classify.js` нь таарсан override-оос **ЗӨВХӨН `category`**-г авдаг — `friendly_name` (газрын нэр) ба `default_note` (шалтгаан) нь гүйлгээний мөрөнд **ХЭЗЭЭ Ч бичигддэггүй**. Тэдгээр нь зөвхөн УНШИХ үед `attachOverrideInfo()`-оор virtual-аар хавсрагдана (`friendly_name`/`override_note` талбар), эсвэл `applyToAll` баталгаажуулалтын АГШИНД `updateCategoryByPattern()` тухайн үед байсан мөрүүдэд бичнэ (мөн `manually_edited=1` тавина). Тиймээс override үүсэхээс ӨМНӨХ ч, ХОЙНОХ ч автомат мөрүүд газрын нэр/шалтгаангүй хоцордог → түүхэн мөрийг [`scripts/backfill-overrides.js`](scripts/backfill-overrides.js)-ээр эвлэрүүлнэ (§3.5). Backfill-ийн таарал нь ingest-тэйгээ ЯГ ИЖИЛ байх ЁСТОЙ, эс бөгөөс дараагийн ingest backfill-ийн тавьсныг эргүүлж дарна |
| ⚠️ **019: буцаалт нь ЭВЕНТ, mutation БИШ** | Хэсэгчилсэн буцаалтыг эх мөрийн `amount`-ыг **бууруулж** хэрэгжүүлэх нь татах мэт санагддаг ч БУРУУ — түүх устаж, "хэдийг зээлүүлсэн бэ" гэдэг мэдээлэл алдагдана. Оронд нь **эсрэг `direction`-той шинэ мөр** нэмнэ; үлдэгдэл нь ҮРГЭЛЖ бүх эвентийн тэмдэгтэй нийлбэр. Тиймээс `getDebtBalances()`/`netBalances()` хоёулаа **ӨӨРЧЛӨГДӨӨГҮЙ**. Шинэ бичлэг нэмэхдээ `repays_entry_id`-г ЗӨВХӨН `addDebtRepayment()`-ээр тавь (`POST /` нь ҮРГЭЛЖ `null` бичдэг) |
| ⚠️ **019: status/delete нь ХҮҮХДҮҮД рүүгээ дамжих ЁСТОЙ** | Буцаалттай эх бичлэгийг **хааж** байгаад хүүхдээ мартвал үлдэгдэл `−20,000` болж "та өртэй" гэсэн ХУДАЛ дүн гарна; **устгаад** мартвал өнчин эвент яг тэр л үр дагавартай. `updateDebtEntry()` (status солигдоход) ба `deleteDebtEntry()` хоёул `repays_entry_id = :id`-аар хүүхдүүдийг нэг транзакцид дагуулна. Ирээдүйд өр дээр шинэ төлөв нэмбэл энэ cascade-ыг ЗААВАЛ дагалдуул |
| ⚠️ **019: `direction`-ийн CHECK-ийг өргөтгөх гэж бүү оролд** | `CHECK (direction IN ('i_lent','i_borrowed'))` нь `CREATE TABLE` дотор шатсан — SQLite-д өргөтгөх ганц зам нь 12 алхамт **table rebuild**. Буцаалтад шинэ утга ХЭРЭГГҮЙ (эсрэг direction нь netting-д ижил утгатай). Ижил зарчим `status`, `currency` баганад ч үйлчилнэ |
| ⚠️ **Parser нь ЗӨВХӨН илгээгчээр шүүдэг — гүйлгээний БИШ и-мэйл ч «гүйлгээ» болдог** | `src/index.js`-ийн `senderMatches()` нь ЗӨВХӨН `from === alert@golomtbank.com`-ыг шалгана; **загварын (template) шалгалт БАЙХГҮЙ**. `src/parsers/golomt.js` дараа нь: (1) `Гүйлгээний дүн` ЭСВЭЛ **`Дүн`** label байвал дүн олдсон гэж үзнэ (`Дүн` нь substring тул «Нийт дүн» гэх мэтэд ч таарна), (2) огнооны label байхгүй бол **текст доторх эхний `YYYY-MM-DD`/`YYYY/MM/DD` токен**-оор огноо авна, (3) `-` тэмдэг ч, `зарлага/данснаас/илгээв` ч, `орлог/дансанд/хүлээн авав` ч байхгүй бол **`else type = 'income'`** гэж ӨГӨГДМӨЛӨӨР орлого болгоно. Тиймээс сурталчилгаа/тайлан/мэдэгдлийн и-мэйл нь «тайлбаргүй · данс `-` · үлдэгдэл NULL · Орлого» гэсэн хиймэл гүйлгээ болж бүртгэгдэнэ. ⚠️ **Ийм и-мэйл тогтмол ирвэл тус бүр ШИНЭ `Message-ID`-тэй тул API-ийн `message_id UNIQUE` дедуп үүнийг ТАСЛАХГҮЙ** — мөр бүр ШИНЭ id, ШИНЭ Discord мэдэгдэл («давтагдаж байна» гэж харагдана). Шинж тэмдэг: `description IS NULL AND account_last4 IS NULL AND account_balance IS NULL`. `txn_date` NULL мөр (ж: id=1144) нь ижил гаралтай. ✅ **2026-10-27-нд production DB-ээс БАТЛАГДСАН:** банкны сугалаат аяны сурталчилгааны и-мэйл 3 удаа ирж (листенерийн `raw_subject` гурвуулаа ижил, UID 7237 → 7621 → 7832 өсөх дараалалтай), тус бүр ШИНЭ `Message-ID`-тэй учраас 3 тусдаа мөр болсон (id 1129 / 1227 / 1287 — ижил дүн, ижил `txn_date`). Ижил шинжтэй мөр DB-д бүгд 10. Анхаарах нь: ижил аяны ӨӨР гарчигтай и-мэйл болон бусад сурталчилгаа 55 удаа `parse_failed` («Шаардлагатай талбар (amount) олдсонгүй») болж ЗӨВ тасарсан — зөвхөн дүнгийн тоо агуулсан ЭНЭ загвар нэвтэрдэг. ✅ **ЗАСАГДСАН (2026-11-30) — DEPLOY ХИЙГДСЭН / LIVE 2026-12-01, commit `cf2a9ee`:** 4 дэх дахилт (id=1374, UID 8083, 2026-11-27) гарсны дараа **загварын guard** нэмэгдэв. `parseGolomt` одоо `templateOk` буцаана (утга / данс-картын сүүлийн орон / үлдэгдэл — ГУРВУУЛАА хоосон бол false), `src/index.js`-ийн шинэ 5.1 алхам түүнийг `skipped` болгож **push ХИЙХГҮЙ** → dashboard-д мөр үүсэхгүй, Discord мэдэгдэхгүй, ops сэрэмжлүүлэг ч илгээхгүй (зөвхөн log). Мөн `else type = 'income'` ӨГӨГДМӨЛ ХАСАГДСАН (дохиогүй бол `expense`). Production-ы 1376 мөр дээр шалгасан: guard нь ЗӨВХӨН тэр 12 сурталчилгааны мөрийг тасална (жинхэнэ гүйлгээ 0); өгөгдмөл орлогын замаар орсон 13 мөрөөс 12 нь сурталчилгаа, 1 нь картын анхны гүйлгээ (id=802, зарлага) — жинхэнэ орлого ганц ч байхгүй. FIRSTTXN загвар маскнаас сүүлийн орон олдог тул нэвтэрнэ. Тест: `test/golomt.test.js`-д 3 шинэ тест (root 406 ✅, api 243 ✅). ⚠️ Одоо байгаа 12 мөр (4×1,000,001 + 8 жижиг) DB-д ХЭВЭЭР — цэвэрлэгээ хийгдээгүй |
| Хасалтын хязгаар хаана хэрэгжсэн бэ | `excluded_amount ≥ 0` — **баганын CHECK**. `excluded_amount ≤ amount` — SQLite-д cross-column CHECK бичих боломжгүй тул **API давхарга (`setTransactionExcludedAmount`) + 2 trigger** (INSERT/UPDATE, `1e-6` хүлцэлтэй). Float нийлбэрийн бөөрөнхийлөлт "бүрэн хасагдсан"-ыг эвдэхээс сэргийлж `EXCLUSION_EPS = 1e-6` хэрэглэдэг |
| ⚠️ **Railway: maintenance mode** | `APP_ENV_BUNDLE_B64` variable байхгүй бол entrypoint нь `sleep infinity` болж процесс асахгүй (crash loop-оос сэргийлэх + AWS-тай зэрэг ажиллахаас хамгаалах зориулалттай). Deploy "SUCCESS" харагдаад апп ажиллахгүй бол ХАМГИЙН ТҮРҮҮНД үүнийг шалга |
| ⚠️ **Railway: аппын env-ийг service variable-аар бүү тавь** | Service variable нь системийн env болж `config/loadEnv.js`-ийн файлаас уншсан утгыг ДАРНА. `DB_PATH` root/api дээр ӨӨР байх ёстой тул энэ нь listener ба API-г **нэг DB рүү** чиглүүлж чимээгүй гэмтээнэ. Зөвхөн `PORT` + `APP_ENV_BUNDLE_B64` (§10.2) |
| ⚠️ **Railway: `PORT`-ыг хатуу тогтоо** | Railway өгөгдмөлөөр 8080 тааж болзошгүй, домейны `targetPort` ч түүнийг дагана. `PORT=3000` **ба** `railway domain update <домейн> --port 3000` хоёуланг тавь — эс бөгөөс домейн 502 буцаана |
| ⚠️ **Railway: volume-тэй service нь zero-downtime БИШ** | Нэг volume хоёр container-д зэрэг mount болохгүй тул deploy бүрт ~30-60 сек тасалдана. И-мэйлийг listener-ийн catch-up нөхнө, гэхдээ dashboard тэр хугацаанд бүтэн унана |
| ⚠️ **`/data`-аас ГАДНА бичсэн нь АЛДАГДАНА** | Container filesystem нь deploy бүрт шинэ. DB, bot state — бүгд `/data` дор байх ЁСТОЙ. `/app/logs` нь pm2-ийн түр зуурын лог (Railway өөрөө логийг хадгална) |
| ⚠️ **`railway.json` 2027-01-01-д хүчингүй** | Config-as-Code deprecated → `.railway/railway.ts` (`railway config migrate`). Түүнээс өмнө шилжүүлэх ХЭРЭГТЭЙ, эс бөгөөс Dockerfile builder сонголт үйлчлэхгүй болно |
| ⚠️ **`railway ssh` ажиллахгүй байсан** | Key зөв бүртгэгдсэн ч "Using SSH key from file..." дээр өлгөгддөг (2026-12-03). Volume-ийг шалгах бодит зам: `railway volume files download` → локалд `node:sqlite`-ээр `integrity_check`. Windows дээр **remote** замд `MSYS_NO_PATHCONV=1`, **локал** замд Windows хэлбэр (`D:/...`) ХЭРЭГТЭЙ |
| ⚠️ **`/api/health` БАЙХГҮЙ** | Бодит route нь **`/health`** ([`api/app.js`](api/app.js)). SPA fallback нь `/api` ба `/health`-ээс бусад БҮХ замд `index.html` буцаадаг тул байхгүй файл (`/privacy.html` г.м.) ч **200 + index.html** буцаана — "200 ирлээ" нь файл байгаа гэсэн үг БИШ. Байгаа эсэхийг **хэмжээ/агуулгаар** шалга |

---

## 15. Одоогийн төлөв (2026-12-03)

- **Railway дээр 4 pm2 процесс online, `https://yourfinance.up.railway.app` амьд.**
- **★ ШИЛЖИЛТ: AWS EC2 → Railway (✅ LIVE 2026-12-03):**
  AWS EC2 2026-12-09-д зогсох тул production Railway-ийн **нэг service** руу шилжив
  (Dockerfile + `pm2-runtime` + `/data` volume). Шинэ файлууд: [`Dockerfile`](Dockerfile),
  [`docker-entrypoint.sh`](docker-entrypoint.sh), [`.dockerignore`](.dockerignore),
  [`railway.json`](railway.json),
  [`scripts/railway-env-bundle.mjs`](scripts/railway-env-bundle.mjs).
  **Аппын код өөрчлөгдөөгүй** — env override болон `0.0.0.0` bind аль хэдийн байсан тул
  AWS-тай 100% backward compatible. Өгөгдөл алдагдал **0**: `transactions` 1386,
  `listener` 1442, sha256 нь AWS → PC → volume гинжин дагуу бүхэлдээ таарсан,
  `integrity_check`/`foreign_key_check` хоёулаа цэвэр. Хуучин домейн
  `golomt-fin.duckdns.org` нь AWS рүү чиглэсэн хэвээр, pm2 зогссон — **rollback-ийн зам**
  (§10.4). **Нээлттэй ажлууд:** `dashboard/public/privacy.html` + `terms.html` БАЙХГҮЙ
  (Google OAuth verification-д шаардагдана), Railway volume backup стратеги
  (`maxBackupsCount: 0`), `railway config migrate` 2027-01-01-ээс өмнө, trial → paid plan,
  volume дээрх `/rt-test.bin` цэвэрлэх.
- **★ СҮҮЛИЙН АЖИЛ — НЭГДСЭН ВАЛЮТЫН МОДЕЛЬ: MNT / USD / EUR (022)
  (✅ DEPLOY ХИЙГДСЭН / LIVE 2026-12-01):**
  Сайт даяар нэг тогтсон валютын загвар. Дүн бүр ӨӨРИЙН эх валютаараа
  хадгалагдаж, ЗӨВХӨН харуулах/тооцоолох үед хөрвүүлэгдэнэ. Хөндсөн файлууд:
  **`config/currency.js` (ШИНЭ, гол)**, `api/db.js`, `api/routes/budget.js`,
  `dashboard/src/lib/format.js`, `dashboard/src/lib/budget.js`,
  `dashboard/src/lib/debt.js`, `dashboard/src/components/Settings.jsx`,
  `Calendar.jsx`, `Planner.jsx`, `ManualSavings.jsx`, `DebtLedger.jsx`,
  `test/currency.test.js` (ШИНЭ), `api/test/currency-settings.test.js` (ШИНЭ),
  `api/test/budget.test.js`, `dashboard/src/lib/budget.test.js`.
  1. **★ ХӨРВҮҮЛЭЛТ ГАНЦХАН ГАЗАР.** `toMnt()`/`fromMnt()` нь `config/currency.js`-д
     (§3.1). Хатуу бичсэн БҮХ үржүүлэл устав: `lib/budget.js`-ийн **`usdToMnt()`
     УСТСАН**, `lib/debt.js`-ийн `eurToMntDisplay` нь wrapper болов,
     `ManualSavings`-ийн `balance.eur * fx.eurMnt` ба `r.amount * fx.eurMnt`
     хоёул helper-ээр дамжина. Inline `$`/`€` текст (`Calendar.markerAmount`,
     `Planner` sub, `DebtLedger.amountText` + `SummaryTile`) нь
     **`money(n, currency)`**-оор солигдож, тэмдэг нь `CURRENCY_SYMBOL`-оос л гарна.
  2. **★ §13.5 — ХУУРАМЧ 0 ЗАСАГДСАН.** Өмнө `usdToMnt(x, undefined)` нь
     `Math.round(x * 0) = 0` буцааж, ханш тохируулаагүй үед захиалга «үнэгүй»
     мэт харагддаг байв. Одоо ханш дутуу → **`null`**: Planner мөрд `—` +
     «Ханш тохируулаагүй — хуваарилалтад ороогүй», Calendar-т «≈» ОГТ гарахгүй.
  3. **Ямар ч валютын subscription.** Тохиргооны хэлбэр
     `{name, day, amountUsd}` → **`{name, day, amount, currency}`** (§5).
     ⚠️ **DB ДАХИН БИЧИГДЭЭГҮЙ** — `user_settings` дээр bulk UPDATE БАЙХГҮЙ,
     миграц БАЙХГҮЙ. Хуучин хэлбэрийг `db.getSettings()` нь УНШИХ үед
     `normalizeSubscriptions()`-ээр хөрвүүлдэг (нэг цэг → backend-ийн бүх
     уншигч автоматаар). Хэрэглэгч дараагийн удаа Хадгалах дарахад шинэ хэлбэр
     persist болно. zod `.strict()` ХЭВЭЭР; танихгүй валют → **400**.
  4. **Гар аргаар удирдсан хадгаламж — ₮ БА € хоёулаа.** Hero карт нийт дүнг
     хоёр хэлбэрээр (`4,524,378₮` / `≈ €1,158.25`). Ханш: амьд FX → тохиргооны
     `eurMnt` → байхгүй бол хөрвүүлэлтгүй; аль ханш хэрэглэснийг ил бичнэ.
     **Backend ХЭЗЭЭ Ч хөрвүүлдэггүй**, `manual_ledger_entries` ХӨНДӨГДӨӨГҮЙ.
  5. **★ BUG FIX — тэмдэг (sign) гээгдэж байсан.** Хуучин «үүнээс €100» мөр нь
     `Math.abs(balance.eur)` хэрэглэдэг байсан тул цэвэр EUR үлдэгдэл СӨРӨГ
     байхад эерэг мэт харагддаг байв. Одоо `Төгрөгөөр: 4,915,000₮ ·
     Еврогоор: −€100` (`moneySigned`, минус нь U+2212).
  6. **Нүдээр шалгагдсан** (vite dev + `:memory:`-ээс тусдаа түр DB дээр
     `{mnt: 4,915,000, eur: −100}` тарьж): hero `4,524,378₮ / ≈ €1,158.25` +
     задаргаа `−€100` ✅ · амьд FX-ийг блоклоход **тохиргооны ханш руу шилжиж**
     `4,503,000₮ / ≈ €1,092.96` + «амьд ханш татагдсангүй» ✅ · Settings-ийн
     валютын select 3 сонголттой, Calendar/Planner `$3.99 · ≈ 14,276₮`,
     `€10 · ≈ 41,200₮`, MNG мөр давхардалгүй ✅ · **дүн нуух горим** бүх шинэ
     мөрөнд үйлчилж, тэмдэг ч задрахгүй (`€*****`) ✅ · **360px ба 1280px
     хоёуланд `scrollWidth === clientWidth`** (хэвтээ scroll БАЙХГҮЙ), console
     алдаа 0 ✅.
  7. **Шинэ 38 тест** (api 262 → **277**, `test/` 87 → **105**, dashboard 32 →
     **37**, root 448 → **486**, бүгд ногоон). Dashboard `npm run build` ✅.
  8. ⚠️ **`dashboard/src/lib/api.js` ЗОРИУД ХӨНДӨГДӨӨГҮЙ** — шинэ API дуудалт
     нэмэгдээгүй (`api.getSettings()` аль хэдийн байсан; `ManualSavings` нь
     `settings`-ээ Calendar-аас prop-оор авна). `BudgetTracker.jsx`,
     `Insights.jsx`, `TransactionTable.jsx` ХӨНДӨГДӨӨГҮЙ.
  9. **DEPLOY:** **API + dashboard** (listener/bot-ууд ХӨНДӨГДӨӨГҮЙ ч
     `config/currency.js` нь дундын тул серверт `git pull` + `pm2 reload`
     бүгдэд нь хийх нь аюулгүй). Миграц БАЙХГҮЙ, өгөгдөлд бичилт БАЙХГҮЙ.
- **★ ӨМНӨХ АЖИЛ — «МӨНГӨ ЮУНД УРССАН» КАРТЫН ACCORDION DRILL-DOWN (021)
  (✅ DEPLOY ХИЙГДСЭН / LIVE 2026-12-01):**
  Ангиллын мөр дээр дарахад ЯГ ТЭР МӨРНИЙ ДООР тухайн сарын гүйлгээнүүд
  газар дээрээ нээгддэг боллоо. **ЗӨВХӨН УНШИХ** — гүйлгээ засах/ангилал
  солих ямар ч функц НЭМЭГДЭЭГҮЙ. Хөндсөн файлууд: `api/db.js`,
  `api/routes/meta.js`, `dashboard/src/lib/analytics.js` (ШИНЭ),
  `dashboard/src/components/Analyze.jsx`, `api/test/by-category-drilldown.test.js` (ШИНЭ).
  1. **Одоо байгаа `GET /transactions`-ыг АШИГЛААГҮЙ — ЯГ ИЖИЛ олонлог
     БУЦААДАГГҮЙ:** тэр нь `excluded_from_budget=0` ба `project_id IS NULL`
     шүүлтгүй (ЗОРИУД, §14), `'Ангилаагүй'` псевдо-хувинг (`category IS NULL
     OR status='pending_review'`) илэрхийлэх БОЛОМЖГҮЙ, бас ангилалтай ч
     `pending_review` мөрийг тэр ангилалдаа буруугаар тооцно. Тиймээс шинэ
     endpoint `GET /analytics/by-category/transactions` нэмэгдэв (§5).
  2. **★ НИЙЛБЭР ТААРНА — дундын SQL фрагмент.** `db.js`-д
     `CATEGORY_BUCKET_SQL` + `monthFlowWhere(type)` гаргаж авч, `getByCategory`
     болон шинэ `getByCategoryTransactions` ХОЁУЛАА түүнийг хэрэглэнэ.
     ⚠️ Шинэ шинжилгээний query нэмэхдээ predicate-ыг ДАХИН БИЧИХГҮЙ —
     зөрвөл жагсаалтын нийлбэр мөрийн дүнтэй **чимээгүй** таарахаа болино.
     `api/test/by-category-drilldown.test.js`-ийн «БҮХ хувин нэг бүрчлэн
     тэнцэнэ» тест нь яг энэ зөрүүг барина.
  3. **Хуудаслалт ЗОРИУД БАЙХГҮЙ** (нийлбэрийн гэрээг хадгалахын тулд);
     клиент тал эхний 20-г үзүүлж «Бүгдийг харах (N)»-ээр үлдсэнийг нээнэ.
  4. **Lazy + кэш** — мөр первый удаа нээгдэхэд л татна, `month+category`
     түлхүүрээр кэшлэж, сар солигдоход ЦЭВЭРЛЭНЭ (нээлттэй мөр ч хаагдана).
  5. **Нүдээр шалгагдсан** (жинхэнэ build, `:memory:` DB-тэй түр сервер дээр
     28 мөр тарьж): дэлгэц дээр гарсан 28 цэвэр дүнгийн нийлбэр = bar-ын
     `615,750₮` ЯГ ТААРСАН · нэг зэрэг зөвхөн нэг мөр нээлттэй · сар солиход
     хаагдсан · 3 төлөв (skeleton / хоосон / алдаа+«Дахин оролдох») ажилласан ·
     **360px:** `scrollWidth === 360` (хэвтээ scroll БАЙХГҮЙ), панелийн
     хамгийн жижиг текст **13px**, хэтэрсэн элемент 0 · donut/bar-ын стиль
     ӨӨРЧЛӨГДӨӨГҮЙ.
  6. **Шинэ 9 тест** (api 253 → **262**, root 439 → **448**, бүгд ногоон).
     Dashboard `npm run build` ✅.
  7. ⚠️ **`dashboard/src/lib/api.js` ЗОРИУД ХӨНДӨГДӨӨГҮЙ** — шинэ дуудалт нь
     тусдаа `dashboard/src/lib/analytics.js` модульд. Refresh-ийн логик
     ХУУЛБАРЛАГДААГҮЙ (§13.9): 401 үед `api.byCategory()`-г дайруулж
     `req()`-ийн refresh-ийг ашиглаад нэг л удаа дахин оролдоно.
  8. **DEPLOY:** энэ бол **бүтэн deploy** (dashboard-only БИШ) — API код
     (`db.js` + `meta.js`) өөрчлөгдсөн тул серверт `git pull` + **`pm2 reload`**
     ЗААВАЛ, дараа нь `dashboard/dist` build+scp. Миграц БАЙХГҮЙ (схем
     хөндөөгүй), өгөгдөлд бичилт БАЙХГҮЙ (бүх зам READ-ONLY).
- **★ ӨМНӨХ АЖИЛ — ШИНЭ АНГИЛАЛ «АЯЛАЛ ЖУУЛЧЛАЛ ✈️» (`travel`, `#702BA1`)
  (✅ DEPLOY ХИЙГДСЭН / LIVE 2026-12-01):**
  13 дахь дээд түвшний ЗАРЛАГЫН ангилал, `CATEGORIES`-ийн **ТӨГСГӨЛД**.
  Хөндсөн үйлдвэрлэлийн код: **`config/categories.js` (гол)**, `api/ai.js`
  (system prompt-д хүрээний зааг), `dashboard/src/lib/format.js` (хоцрогдсон
  dead code цэвэрлэгээ). Гол invariant-ууд:
  1. **KEYWORD БАЙХГҮЙ (зориуд)** — `CATEGORY_RULES`-д бичлэг ОГТ алга.
     Аялалын мерчант ingest дээр `category=NULL, status='pending_review'` руу
     унана; зөвхөн хэрэглэгчийн сонголт → override-оор ангилагдана (§8).
  2. **«Тээвэр»-ээс keyword УСТГААГҮЙ** — аудитад хот хоорондын аялалд таарах
     keyword НЭГ Ч байгаагүй → ingest-ийн зан төлөв **100% хэвээр**.
  3. **МИГРАЦ БАЙХГҮЙ, БИЧИЛТ БАЙХГҮЙ** — `transactions`/`category_overrides`
     дээр `UPDATE` нэг ч алга; `manually_edited=1` мөр ба одоо байгаа
     override-ууд ХӨНДӨГДӨӨГҮЙ. Схем ОГТ өөрчлөгдөөгүй (§6).
  4. **Bot-ын layout хязгаарт багтсан** — зарлага 11→12 ангилал: Discord
     **4 эгнээ / 13 товч** (хязгаар 5/25, эгнээний тоо ӨӨРЧЛӨГДӨӨГҮЙ),
     Telegram 4 эгнээ `[5,5,2,1]`, `callback_data` 15 байт (хязгаар 64).
     POS «Газрын нэр» / POS биш «Шалтгаан» modal урсгал ӨӨРЧЛӨГДӨӨГҮЙ.
  5. **360px шалгагдсан** (жинхэнэ build-ийн CSS дээр рендерлэж хэмжсэн):
     `scrollWidth === 360`, хэвтээ scroll БАЙХГҮЙ, 13px-ээс жижиг текст БАЙХГҮЙ.
  6. **Шинэ 33 тест** (нийт 406 → **439**, бүгд ногоон). Dashboard `npm run build` ✅.
  7. `scripts/travel-candidates.dryrun.mjs` — read-only диагностик (§3.5).
     Locale snapshot (1,013 мөр): нэр дэвшигч 2, хоёул бүдэг `TICKET` хэв
     маягаар; `manually_edited=1` **0**, override-оор хучигдсан **0**.
     Код өөрчлөлтийн ӨМНӨ/ДАРАА гаралт ИЖИЛ (өгөгдөл хөндөгдөөгүйн нотолгоо).
  8. ⚠️ **ҮЛДСЭН ДАВХЦАЛ (ЗАСААГҮЙ):** Боловсролын `'book'` keyword нь
     `BOOKING.COM`-д таарна → захиалгын платформ `pending_review` руу
     УНАХГҮЙ, «Боловсрол» болно (§8). Тусдаа шийдвэр.
- **★ ӨМНӨХ АЖИЛ — DISCORD EMBED ДЭЭР ҮЛДЭГДЭЛ + ДООД ХЯЗГААРЫН СЭРЭМЖЛҮҮЛЭГ
  (✅ DEPLOY ХИЙГДСЭН / LIVE 2026-12-01):**
  Discord-ийн гүйлгээний embed бүрт (classified БА pending, шинэ пост БА `PATCH
  .../category`-ийн дараах edit) **«Үлдэгдэл»** inline талбар нэмэгдэв —
  `transactions.account_balance` (миграц 012). Дүрмүүдийг §9-өөс үз. Гол invariant-ууд:
  1. **`account_balance` NULL бол талбар ОГТ ГАРАХГҮЙ** — bot үлдэгдлийг ХЭЗЭЭ Ч
     тооцоолж/нөхөж бичихгүй (§13.5). `0` нь бодит утга тул гарна.
  2. **Доод хязгаарын ⚠️ нь ЗӨВХӨН «сүүлийн үлдэгдэл» мөрөнд** — хоцорсон/backfill
     гүйлгээний ТҮҮХЭН дүнгээр хуурамч дуугарахгүй. Сүүлийн БИШ мөр нь
     **«Үлдэгдэл (тухайн үед)»** шошготой, сэрэмжлүүлэггүй гарна.
  3. `budgetFloor` тавиагүй / `0` / сөрөг / JSON эвдэрсэн / `user_settings` эсвэл
     `account_balance` байхгүй → сэрэмжлүүлэг ч, талбар ч үгүй, **мэдэгдэл унахгүй**.
  4. **Миграц БАЙХГҮЙ, бичилт БАЙХГҮЙ** — bot зөвхөн SELECT (owner-оор шүүсэн,
     `WHERE user_id = <owner>`). Хүргэлт өөрчлөгдөөгүй (digest/дарангуйлал үгүй).
  Хоёр нэмэлт уншилт (`budgetFloor`, сүүлийн үлдэгдэлтэй мөрийн id) нь **poll цикл
  тутамд НЭГ удаа**, засварын үед дахин. Шинэ тест **12**
  (`discord/test/balance.test.js`) — Discord багц 16 → **28**, нийт **403** ногоон.
  `scripts/discord-edit.verify.mjs` нь end-to-end (`createApp` + `:memory:`) 5 шалгалтаар
  өргөжив (13 → 18 баталгаа). Зөвхөн `discord/` хөндөгдсөн — API/listener/dashboard
  ОГТ хөндөгдөөгүй, тиймээс deploy нь `git pull` + `pm2 reload bank-discord` л.
  ✅ **БАТЛАГДСАН + ЗАСАГДСАН асуудал (Part A диагностик 2026-10-27, guard 2026-11-30):**
  owner-ийн Discord дээр «том дүнтэй, тайлбаргүй, огноо нь тогтмол 2026-04-01» орлогын мэдэгдэл
  давтан гарсан нь **НЭГ мэдэгдэл дахин постлогдсон БИШ** — production DB-ээс
  уншсанаар банкны **сурталчилгааны (сугалаат аяны) и-мэйл** 3 УДАА ирж, тус бүр нь
  ШИНЭ `Message-ID`-тэй тул 3 ТУСДАА мөр болсон (ижил дүн, ижил `txn_date`). Листенерийн
  `raw_subject` нь гурвуулаа ижил сурталчилгааны гарчиг, UID нь өсөх дараалалтай
  (дахин уншилт/replay БИШ). Сүүлийнх нь Gmail-ийн ~2 долоо хоногийн тасалдлын
  дараах нэг багц catch-up дотор ирсэн тул owner «холбогдсоноос хойш» гэж харсан.
  `.bot-state.json` нь `MAX(id)`-тай тэнцүү, бичих эрхтэй → **bot-ын cursor унаагүй**;
  листенерийн `uidValidity` өөрчлөгдөөгүй, catch-up-ууд `processed:0` →
  **дахин ingest БИШ**; API-ийн `message_id UNIQUE` дедуп **зөв ажиллаж байна** (ижил
  и-мэйл хоёр дахь удаа орохгүй). Өөрөөр хэлбэл дедупын бус, **parse-ийн** асуудал —
  §14-ийн «Parser нь ЗӨВХӨН илгээгчээр шүүдэг» мөрийг үз. Ижил шинжтэй мөр DB-д
  бүгд 12 (`description` хоосон + `account_last4` NULL + `account_balance` NULL), үүнд
  `txn_date` NULL мөрүүд (ж: id=1144) ч багтана. **ЗАСАГДСАН 2026-11-30, LIVE 2026-12-01 (commit `cf2a9ee`):** 4 дэх дахилт (id=1374, 2026-11-27 04:32, UID 8083)
  гарсны дараа owner баталж, загварын guard нэмэгдэв (§14-ийн мөрийг үз). Ямар ч мөр
  устгаагүй, ямар ч state файл хөндөөгүй — одоо байгаа 12 мөрийн цэвэрлэгээ ХИЙГДЭЭГҮЙ.
- **Өмнөх ажил — ХЭСЭГЧИЛСЭН БУЦААЛТ + ОРЛОГЫН АВТОМАТ ХАСАЛТ (миграц **019**,
  ✅ **DEPLOY ХИЙГДСЭН / LIVE 2026-08-17, commit `4d3878e`**):**
  Хоёр бодит дутагдлыг хаав.
  1. **Хэсэгчилсэн буцаалт.** Өмнө нь "Мөнх-од танд 50,000₮ өртэй"-г ЗӨВХӨН БҮТНЭЭР
     хаах боломжтой байсан. Одоо `POST /api/debt-ledger/:id/repay` нь **тусдаа эвент**
     үүсгэж (эсрэг `direction` + `repays_entry_id`), үлдэгдэл **30,000₮** болно.
     Эх мөрийн `amount` ЗАСАГДАХГҮЙ, түүхэнд ХОЁУЛАА үлдэнэ.
  2. **Орлого хиймлээр өсөх алдаа.** Банкаар ирсэн буцаалтыг `linkedTransactionId`-аар
     холбоход тэр ОРЛОГЫН гүйлгээ `excluded_from_budget=1` + `manually_edited=1` болж
     `/summary`, `/analytics/by-category`-ийн `totalIncome`-оос гарна.
     ⚠️ **ҮЛДЭГДЭЛ ХӨНДӨГДӨӨГҮЙ** — `/balance-history` нь **БАЙТ ТУТМАА ИЖИЛ**
     (тестээр түгжсэн). Бэлнээр буцаах = холбоосгүй эвент, бүрэн хүчинтэй.
  3. **Миграц 019:** `debt_ledger.repays_entry_id` (`INTEGER NULL`, self-FK,
     `ON DELETE SET NULL`) + `idx_debt_ledger_repays`. Additive, **backfill БАЙХГҮЙ**.
     `direction`-ийн CHECK-д хүрээгүй (table rebuild-ээс зайлсхийв — §14).
  4. **Cascade:** эх бичлэгийг хаах/нээх нь буцаалтууд руугаа дамжина (эс бөгөөс
     үлдэгдэл ХУДАЛ сөрөг болно); эх бичлэг устахад буцаалтууд ХАМТ устана.
     Бүх мутаци (`repay`/`link`/`unlink`/`delete`/`close`) **нэг SQLite транзакцид**.
  5. **UI:** `DebtLedger.jsx`-ийн түүхийн мөр бүрт **«Буцаалт»** товч (нээлттэй эх
     бичлэг дээр), inline `RepayForm` (үлдэгдлээр prefill, гүйлгээ холбох select),
     буцаалтын мөр нь `↩` тэмдэг + «буцаалт» шошготой, эх мөр нь
     «20,000₮ буцаагдсан · үлдэгдэл 30,000₮» гэж харуулна.
  Шинэ тест **32** (`api/test/debt-repayment.test.js` 26 + `dashboard/src/lib/debt.test.js`
  +6) — тухайн үед нийт **371** ногоон (өмнөх 339). `dashboard/dist` дахин build хийгдсэн.
  ✅ **DEPLOY-ийн бодит үр дүн (2026-08-17):** backup эхлээд авсан
  (`~/backups/*-20260817-123611.*` — хоёр DB + WAL/SHM + хоёр `.env`).
  `git pull --ff-only` цэвэр fast-forward. Миграц 019 батлагдав:
  `repays_entry_id` (INTEGER, notnull=0, default NULL) + `idx_debt_ledger_repays`
  БАЙНА. **Мөрийн тоо ӨМНӨХ/ДАРААХ ЯГ ИЖИЛ** — transactions **1158**, users **2**,
  debt_ledger **9** (бүгд `repays_entry_id IS NULL` = backfill хийгээгүйн баталгаа),
  `excluded_from_budget=1` **5**, `excluded_amount>0` **9**, manual_ledger **3**,
  `SUM(amount)` **98,283,988.39** (бүгд өөрчлөгдөөгүй). Нээлттэй өр: Мөнх-Од
  10,000₮ ба Мөнх-од 50,000₮ — үлдэгдэл хэвээр. 4 pm2 процесс online, `/health` ok,
  dashboard 200, api-error.log ХООСОН, listener `✅ Gmail IMAP холбогдлоо`.
  ⚠️ **Production-д туршилтын бичлэг ҮҮСГЭЭГҮЙ** (0 буцаалт) — шалгалт бүр
  read-only query байсан.
  💡 **`dist`-ийг scp хийх ШААРДЛАГАГҮЙ байв:** сервер дээрээ `npm run build`
  хийхэд asset hash + md5 нь локалынхтай **БАЙТ ТУТМАА ИЖИЛ** гарсан
  (`index-B1Ck2jwj.js` `fb5fcb29…`) — ижил эх кодоос ижил bundle. HTTPS-ээр
  татаж шинэ UI мөрүүд («Буцаалт бүртгэх», «буцаагдсан · үлдэгдэл», `/repay`)
  bundle дотор байгааг баталсан.
  ⚠️ Мэдэгдсэн жижиг сул тал: Бүртгэл табын дээд талын «Энэ сарын орлого» карт нь
  таб солиход **дахин татдаггүй** тул Шинжилгээ табад буцаалт бүртгэсний дараа
  reload хийтэл хуучин дүнгээ харуулна (өмнөөс байсан зан төлөв, энэ ажлын
  оруулсан регресс БИШ; засах бол компонент хоорондын refresh хэрэгтэй).
- **★ ӨМНӨХ АЖИЛ — ДЭД АНГИЛЛЫН СУУРЬ + 2 ШИНЭ АНГИЛАЛ (миграц **018**,
  ✅ **DEPLOY ХИЙГДСЭН / LIVE 2026-08-12, commit `db429f6`**):**
  Гурван prompt-ын **2 дахь** нь. Энэ фазад **КЛИЕНТИЙН UI НЭМЭЭГҮЙ** — bot-ын хоёр
  шатат урсгал, dashboard-ийн dropdown, аналитикийн drill-down бүгд **Prompt 3**.
  1. **2 шинэ ангилал** (`CATEGORIES`-ийн ТӨГСГӨЛД, шинэ id): **Эрүүл мэнд** 🏥
     `health` `#C05746` · **Орон сууц & коммунал** 🏠 `housing` `#5B7B9A`. Хоёул
     **зөвхөн зарлага** (`CATEGORY_APPLICABILITY`). Бүх surface нь
     `config/categories.js`-ээс рендерлэдэг тул эдгээр **шууд сонгогдох болно** →
     «Эрүүл мэндийн ангилал алга» дутагдал ХААГДЛАА.
  2. **Дэд ангиллын таксономи** (`SUBCATEGORIES`, 8 эцэгт 30 дэд ангилал; §8.0) +
     `subcategoriesFor()` / `subcategoryValid()` (★ fail-closed) / `subcategoryLabel()`.
     `other`/`apparel`/`edu`/`leisure` нь ХООСОН (хэвийн төлөв).
  3. **Миграц 018:** `transactions.subcategory` + `category_overrides.subcategory`
     (хоёул `TEXT` NULL, `hasColumn()` хамгаалалттай, **backfill БАЙХГҮЙ**).
     ⚠️ Миграцын гинж 017-д зогссон байсныг ЖИНХЭНЭ кодоос уншиж баталсан —
     §15-ийн "018/019" шошго нь ФИЧЕРИЙН БАГЦ, миграцын дугаар БИШ (§6).
  4. **Backend plumbing:** `schema.js` (сонголттой `subcategory`) · `PATCH
     /:id/category` (сонголттой, харьяаллыг шалгана → 400, `applyToAll` үед
     override-д ч бичнэ) · `classify.js` (таарсан override → ХОЁУЛАН). Дэд ангилал
     **keyword-оор ХЭЗЭЭ Ч оногдохгүй**.
  ⚠️ **ГЭРЭЭ:** DB-д МОНГОЛ label хадгална (id БИШ); `subcategory` нь ҮРГЭЛЖ өөрийн
  `category`-д харьяалагдана — ангилал солиход өнчирсөн утга NULL болж цэвэрлэгдэнэ.
  **Одоо байгаа БҮХ мөрийн `subcategory` = NULL**, нэг ч ангиллын утга
  ӨӨРЧЛӨГДӨӨГҮЙ, `manually_edited=1` мөр хөндөгдөөгүй.
  Шинэ тест **30** (дундын `subcategories` 11, API `subcategory` 18, Discord +1) —
  нийт **339** ногоон (өмнөх 309).
  ⚠️ **DEPLOY нь Prompt 1-ээс ДҮҮРЭН:** миграц бий → **DB backup ЗААВАЛ**;
  `bank-api` reload; хоёр bot reload (2 шинэ товч); **dashboard rebuild + `dist` хуулах**
  (config нь build-д bundled — эс бөгөөс шинэ 2 ангилал UI-д ГАРАХГҮЙ).
  **Listener-тэй ХАМТ гаргах ШААРДЛАГАГҮЙ** — `src/` дор нэг ч файл өөрчлөгдөөгүй,
  listener дэд ангилал илгээдэггүй, `subcategory` нь schema-д сонголттой тул хуучин
  payload 400 болохгүй (нэг талыг түрүүлж гаргасан ч эвдрэхгүй).
  ✅ Discord-ийн товчны байрлал 12 ангилал дээр ч багтана: зарлага 11 товч →
  3 эгнээ + талбарын 1 эгнээ = **4 ≤ 5** (нийт 12 ≤ 25). Нөөц 1 эгнээ — ангилал
  ~20 хүрэхэд хуудаслалт хэрэгтэй болно (тестээр түгжсэн).
  **DEPLOY-ийн бодит явц (2026-08-12):** DB backup ЗААВАЛ хийгдсэн
  (`backups/transactions-2026-08-12_1420.sqlite.gz`, 159 KB, `integrity_check: ok`,
  дотор нь 1,144 мөр — live-тай таарсан) → `git pull --ff-only` (a2c6c46→db429f6) →
  `pm2 reload bank-api` (миграц 018 API асахад ажилласан) → **миграцын GATE шалгасны
  дараа** хоёр bot-ыг ТУС ТУСАД НЬ reload → dashboard build + `dist` scp.
  ★ **Миграцын баталгаа (production DB):** `transactions.subcategory` ба
  `category_overrides.subcategory` тус бүр **ЯГ 1 удаа** нэмэгдсэн ·
  мөрийн тоо **1,144 → 1,144**, override **47 → 47**, `manually_edited=1` **87 → 87**,
  `MAX(id)` **1144 → 1144** (нэг ч мөр хөндөгдөөгүй) · `subcategory IS NOT NULL`
  хоёр хүснэгтэд ч **0** (backfill байхгүй нь батлагдсан) · ашиглагдаж буй ангилал
  **10** хэвээр. `GET /api/categories` → **12** (Эрүүл мэнд + Орон сууц & коммунал
  орсон), `/health` = ok. Серверийн БОДИТ код дээр `node --test` = **339/339 ногоон**.
  Dashboard-ийн шинэ bundle (`index-e4Vf0ZtO.js`) нь served `index.html`-ээс
  заагдаж, дотор нь хоёр шинэ ангилал байгааг HTTPS-ээр шалгасан.
  pm2: `bank-api` ↺26→27 · `bank-discord` ↺10→11 · `bank-telegram` ↺12→13 (тус бүр
  НЭГ л удаа) · **`bank-listener` ХӨНДӨӨГҮЙ** (↺14, 6D uptime — co-deploy
  шаардлагагүй нь практикт батлагдсан).
  ⏳ **Үлдсэн (хүн хийх):** амьд web UI дээр нүдээр шалгах — шинэ 2 ангилал
  сонголтод гарч буй эсэх, гүйлгээг «Эрүүл мэнд» болгож хадгалахад
  `manually_edited=1` болох эсэх. Deploy-ийн үед `pending_review` мөр **0** байсан
  тул bot-ын шинэ товчийг ч бодит мэдэгдэл дээр хараахан шалгаагүй.
- **★ Өмнөх ажил — BOT-ЫН PAYLOAD ТОГТМОЛ ID БОЛОВ (019, ✅ СЕРВЕРТ ГАРСАН
  2026-08-12, commit `a2c6c46` — ⏳ АМЬД ТАПЫН ШАЛГАЛТ ХҮЛЭЭГДЭЖ БАЙНА, доороос үз).
  МИГРАЦ БАЙХГҮЙ — schema огт хөндөөгүй, DB-д бичигдэх утга ӨӨРЧЛӨГДӨӨГҮЙ:** Discord/Telegram нь ангиллыг товчны payload
  дотор `CATEGORIES` массив дахь **ИНДЕКСЭЭР** дамжуулдаг байсныг **ТОГТМОЛ
  string id**-ээр солив (`dining`/`grocery`/`transport`/`income`/`transfer`/`subs`/
  `edu`/`leisure`/`apparel`/`other`). Энэ бол **зан төлөв ИЖИЛ, цэвэр refactor** —
  ангилал нэмээгүй/хасаагүй/нэр-emoji-өнгө өөрчлөөгүй, дараалал хэвээр, DB бичилт
  байт бүрээрээ ижил (`scripts/category-id.verify.mjs` нь 9 ангилал бүрд «товчны
  шошго = DB-д бичигдсэн ангилал»-ыг жинхэнэ API дээр баталсан). Зорилго: дараагийн
  **дэд ангиллын (subcategory)** ажил `CATEGORIES`-д шинэ мөр нэмэхэд нислэг дунд
  байгаа товчнууд буруу ангилал руу шилжихээс сэргийлэх (§14-ийн индексийн урхи
  **ШИЙДЭГДЛЭЭ**).
  `config/categories.js`: `CATEGORY_META`-д `id`, `byId()`/`idFor()` (Map — массив руу
  индекслэхгүй), `listCategoriesWithIdFor()`; `listCategoriesWithIndexFor()` УСТСАН.
  Хоёр bot-ын codec (`categoryById`, `encodeButtonId`, `encodeModalId`, `parseId` →
  `catId`), builder (`notify.js` ×2), handler (`bot.js` ×2, Telegram-ийн `pending`
  төлөв `catIdx`→`catId`).
  ⚠️ **НИСЛЭГ ДУНДЫН АЮУЛГҮЙ БАЙДАЛ:** deploy-ийн ӨМНӨ илгээгдсэн мэдэгдлийн товч
  индексээр кодлогдсон (`c|123|4|1`). Шинэ парсер массив руу индекслэх fallback
  **ОГТ ХИЙХГҮЙ** — бүх id үсгэн тул `"4"` нь Map-д олдохгүй → `null` → «⚠️ Энэ
  мэдэгдэл хуучирсан байна. Дахин ачаална уу» гэсэн эелдэг хариу (Discord нь
  мессежийг шинэ товчнуудаар нь сэргээнэ). **PATCH огт дуудагдахгүй** тул мөр
  `pending_review` хэвээр, override ч үүсэхгүй — тестээр түгжсэн.
  **Ingest зам (`api/`, `src/`) ХӨНДӨӨГҮЙ** — `api/` дор нэг ч файл өөрчлөгдөөгүй тул
  API+listener-ийг хамт гаргах шаардлагагүй; deploy нь **зөвхөн хоёр bot** (§10).
  Шинэ тест 13 (дундын `categoryStableId` 6 + `categoryButtonId` 6, Discord +1);
  `categoryButtonIndex.test.js` (4) устсан — нийт **309** ногоон.
  Дашрамд: `scripts/discord-edit.verify.mjs` нь multi-tenant ingest гарснаас хойш
  `userId`-гүй POST-оор [B]-ээс цааш **унадаг байсныг** (энэ refactor-той хамааралгүй,
  өмнөх ажлын хоцрогдол) зассан.
  **DEPLOY (2026-08-12):** `git pull --ff-only` (a55c94a→a2c6c46) + `pm2 reload
  bank-discord` ба `bank-telegram` **тус тусад нь** (§10-ийн gotcha). `bank-api` /
  `bank-listener` ХӨНДӨӨГҮЙ (5D uptime хэвээр), DB backup хийгээгүй (миграцгүй),
  dashboard `dist` дахин build хийгээгүй. Хоёр bot `online`, restart тоолуур
  9→10 / 11→12 (нэг л удаа, өсөөгүй), лог цэвэр (`Discord bot нэвтэрлээ`,
  `Telegram bot эхэллээ (long polling)`).
  Серверийн БОДИТ кодон дээр `node --test` = **309/309 ногоон** ба
  `scripts/category-id.verify.mjs` = **9/9 PASS** (`:memory:` DB, production
  өгөгдөл хөндөөгүй) — товчны шошго = DB-д бичигдэх ангилал, хуучин payload → null.
  ⏳ **ҮЛДСЭН ШАЛГАЛТ (хүн таплах шаардлагатай):** deploy-ийн үед production-д
  `pending_review` мөр **0** байсан тул (а) шинэ pending гүйлгээн дээр
  pending→confirm тап, (б) deploy-ийн ӨМНӨ илгээгдсэн хуучин мэдэгдэл дээрх тап
  («хуучирсан» хариу + мөр хөндөгдөхгүй) хоёр хараахан хийгдээгүй.
  Эдгээр батлагдсаны дараа энэ мөрийг «бүрэн баталгаажсан» болгож шинэчилнэ.
- Calendar/Telegram холбогдоогүй. Telegram bot ажиллаж байна.
- AI ангилал **унтраалттай** (`AI_CATEGORIZATION_ENABLED=false`) — credit байхгүй. Асаахад
  танигдаагүй мерчантад санал өгнө; унтраалттай үед зүгээр pending_review болно.
- **★ Шинэ ops хэрэгсэл — OVERRIDE BACKFILL (`scripts/backfill-overrides.js`,
  ✅ PRODUCTION-Д АЖИЛЛУУЛСАН 2026-08-07, commit `0b8747a`):** Override-ийн
  `friendly_name`/`default_note`-г ingest ХЭЗЭЭ Ч мөрөнд бичдэггүй байсныг (§14)
  түүхэн мөрүүд дээр нөхөв. Схем хөндөөгүй, миграц БАЙХГҮЙ, ingest pipeline
  (`api/classify.js`) хөндөөгүй, `pm2 reload` хийгээгүй (шаардлагагүй).
  Бодит DB дээрх үр дүн: `transactions` = **1,126** · `category_overrides` = **42**
  (бүгд `user_id=1`; `user_id=3`-д гүйлгээ алга) · override-т таарсан **217** мөр ·
  `manually_edited=1` тул алгассан **74** мөр · **бичигдсэн 11 мөр**
  (`merchant_place` **4** · `note` **7** · `category` **0** — ангилал аль хэдийн зөв
  байсан, зөвхөн газрын нэр/шалтгаан дутуу). 11 мөр бүгд `NULL → утга` —
  **дарж бичсэн утга 0**. `manually_edited=1` тоо **77 → 77** (өөрчлөгдөөгүй).
  Дараа нь дахин dry-run → **0 мөр** (идемпотент, бодит DB дээр батлагдсан).
  Өмнө нь `scripts/backup.sh` (`transactions-2026-08-07_1208.sqlite.gz`,
  `integrity_check: ok`). Хожим override нэмэгдэх бүрд дахин ажиллуулж болно.
- **★ Өмнөх ажил — АНГИЛЛЫН ХАМААРАЛ / applicability (018, ✅ DEPLOY ХИЙГДСЭН
  2026-08-06, commit `03b8ab8`). МИГРАЦ БАЙХГҮЙ — schema хөндөөгүй, зөвхөн одоо байгаа
  `type` баганыг УНШИНА:** Зарлаган гүйлгээн дээр ангилал сонгохдоо "Орлого" гарч,
  хадгаламж татах зэрэг мөрийг утгагүй ангилах боломжтой байсныг хаав.
  `config/categories.js`-д `CATEGORY_APPLICABILITY` + `isCategoryAllowedFor()` (★ ганц
  предикат, **fail-open**) + `categoriesFor()` + `listCategoriesWithIndexFor()` нэмэгдэв
  (§8.1). Зургаан цэг шүүдэг болов: Dashboard `RowPanel` ба `ConfirmModal`
  (мөрийн `type` аль хэдийн scope-д — plumbing хэрэггүй), Discord товчны эгнээ ба
  засварын select, Telegram keyboard (builder бүр НЭГ параметр авав), сервер тал
  `PATCH /:id/category` → 400. `POST /overrides`-д **хэсэгчилсэн** шалгалт (type
  тодорхойлох боломжгүй — §5). `api/ai.js`-ийн prompt-оос орлогын ангилал хасагдав
  (AI салаа зөвхөн зарлагад хүрдэг тул "Орлого" санал ҮРГЭЛЖ буруу байсан).
  ⚠️ Bot-ын **индексийн урхи** (§14) — шүүсэн ч ЖИНХЭНЭ индекс кодлогдоно, тестээр түгжсэн.
  → **019-д энэ урхи бүрмөсөн арилсан** (индекс кодлол өөрөө устаж, тогтмол id болсон).
  Шинэ тест **36** (дундын 13, API 11, Discord 6, Telegram 6) — нийт **300** ногоон.
  Хуучин "хууль бус" мөрүүдэд **миграц хийгээгүй** (зориуд) — харагдац эвдрээгүйг
  бодит апп дээр шалгасан. Deploy: dashboard `dist` + API + хоёр bot.
  ⚠️ Энэ нь **Phase 1** — override-ийн type-predicate (`classify.js`-ийн lookup нь
  type үл харна) нь ТУСДАА ажил, schema өөрчлөлт шаардана.
- **Өмнөх ажил — МЭДЭГДЭЛ ИРСЭН ЦАГ (миграц 017, ✅ DEPLOY ХИЙГДСЭН 2026-08-06,
  commit `03b8ab8`):** Голомтын имэйлийн BODY-д зөвхөн ОГНОО байдгийг тогтоож, гүйлгээний
  цагийг Gmail имэйлийн `Date:` header-ээс авдаг болов. `transactions.email_received_at`
  (TEXT NULL, ISO 8601 **UTC**, backfill байхгүй) · дундын `config/txfields.js`-д
  `isoInstant()` (Date → ISO UTC эсвэл null) + `ubTimeLabel()` (ISO → УБ `HH:mm`) ·
  listener-ийн push payload бүтээлт `src/payload.js` болж салсан (тестлэгдэх боломжтой) ·
  `emailReceivedAt` нь `api/schema.js`-д сонголттой `z.string().datetime()` ·
  Discord embed-ийн «Огноо» = `2026-08-05 · 14:32` · dashboard-д огнооны нүдэн дээр
  tooltip (`Банкны мэдэгдэл ирсэн: 14:32`) + expand панелд `🕒` мөр.
  ⚠️ `txn_date` ХӨНДӨГДӨӨГҮЙ; цаггүй мөрд юу ч харуулахгүй (хуурамч "00:00" байхгүй).
  Шинэ тест 14 (listener 5, API 6, Discord 3) — тухайн үед нийт **264** ногоон.
  ⚠️ API + listener-ийг **ХАМТ** deploy хийнэ (§10). Талбар нь сонголттой тул аль нэг нь
  түрүүлсэн ч 400 гарахгүй (зөвхөн цаг нь түр бүртгэгдэхгүй) — гэхдээ хамт гаргах нь зөв.
- **Өмнөх ажил — ХЭСЭГЧИЛСЭН ХАСАЛТ / хуваасан зардал (миграц 016, ✅ DEPLOY ХИЙГДСЭН
  2026-08-06, commit `03b8ab8`):** хасалт нь туг биш **ДҮН** болсон
  (`transactions.excluded_amount` + `debt_ledger.exclusion_share`), 4 analytics query нь
  мөр шүүхийн оронд **цэвэр дүн нийлбэрлэдэг**, нэг гүйлгээнд олон бичлэг холбогдож
  тус бүр хувь хэмжээгээ нэмдэг. Шийдэгдсэн кэйс: 90,000₮ хоолны данснаас Болдын 30к,
  Ганагийн 25к нь гарч, **өөрийн 35к «Гадуур хооллолт»-д ҮЛДЭНЭ**. Үлдэгдэл/balance-history
  **байт бүрээрээ хэвээр** (тест `deepEqual`-ээр түгжсэн). UI: DebtLedger-ийн «хүний хэсэг»
  талбар (үлдэгдлээр хязгаарлагдсан) + гүйлгээний мөрийн `↩ … буцаагдсан` / `цэвэр …` тэмдэглэгээ.
  Шинэ тест `api/test/partial-exclusion.test.js` (12) + `debt.test.js`-д 3 (тухайн үед нийт 250).
  Хуучин 2 тест **зориудаар** шинэчлэгдсэн (015-д хуваасан зардал бүхлээрээ хасагддаг байсан
  нь энэ ажлын засаж буй ЯГ ТЭР алдаа) — дэлгэрэнгүйг §12/§14-өөс.
- **Өмнөх ажил — Өрийн дэвтэр + төсвөөс хасах туг (commit `6951061`, серверт ГАРСАН):**
  миграц 015 (`debt_ledger` + `transactions.excluded_from_budget`), `routes/debtLedger.js`,
  `PATCH /transactions/:id/exclusion`, `dashboard/src/lib/debt.js` (цэвэр netting),
  `DebtLedger.jsx` (Шинжилгээ табын дотор). Нөхөн төлбөрийн кэйс шийдэгдсэн: найзын
  билетийн зардал ангиллын төсвөөс гарч, үлдэгдэлд хэвээр үлдэнэ.
  Production-д миграц баталгаажсан (`debt_ledger` + 3 индекс + багана байна).
- **Өмнөх ажил — гүйлгээний үйлдлийн parity (§9):** `config/transactionActions.js` дундын
  капабилити модуль нэмэгдэж, Discord/Telegram/Website гурвуулан ижил чадвартай болсон
  (ангилал дахин засах, талбар засах, устгах, `applyToAll` default OFF + баталгаажуулалт).
  Backend: `PATCH /:id/category`-ийн override авто-эскалаци тасарсан (`learn = !!applyToAll`),
  `PATCH /:id/note` нь `merchantPlace`-ийг ч хүлээж авдаг болсон (шинэ route нэмээгүй).
  Энэ ажил **серверт гарсан** (commit `1f900e4`).
- **Production-ы БОДИТ тоо (live DB-ээс уншсан, 2026-08-12 миграц 018 deploy-ийн ДАРАА):**
  `users` = **2** (id=1 admin, id=3 user) · `transactions` = **1,144** (`MAX(id)`=1144) ·
  `category_overrides` = **47** · `manually_edited=1` = **87** ·
  **`subcategory` бүгд NULL** (хоёр хүснэгтэд ч — 018-д backfill хийгээгүй) ·
  ашиглагдаж буй ялгаатай ангилал = **10** (шинэ 2 нь хараахан хэрэглэгдээгүй).
  ⚠️ Ажиглалт: `id=1144` (орлого, 2026-08-12) дээр **`txn_date` NULL** байна —
  parse-ийн хоцрогдол байж магадгүй (энэ deploy-той хамааралгүй). `txn_date` NULL
  мөр нь `/monthly`, `/balance-history`, `by-category` зэрэг огноонд тулгуурласан
  нэгтгэлээс УНАДАГ тул тусад нь шалгах ЁСТОЙ.
  *(Өмнөх хэмжилт 2026-08-06: transactions 1,123 · overrides 39 · debt_ledger 3 ·
  `excluded_from_budget=1` = 3 · үлдэгдэл 988,369.73₮.)*
  → **016-ын backfill баталгаажсан:** 3 хасагдсан мөр бүрд `excluded_amount = amount`
  (бүгд FULL: id 1084/85,000₮ · 1087/51,400₮ · 1090/10,000₮), туг ↔ дүнгийн зөрүү
  **0 мөр** (хоёр чиглэлд ч), хэтэрсэн/сөрөг **0**. `debt_ledger`-ийн 3 бичлэгийн
  `exclusion_share` бүгд NULL = "бүтэн дүн" (016-ын `exclusionShare ?? amount` загвар).
  → **017:** `email_received_at` = **0 мөрд** бөглөгдсөн — backfill ЗОРИУДААР байхгүй,
  зөвхөн ЦААШИД ирэх и-мэйл цагтай болно.
  → **Үлдэгдэл хөндөгдөөгүй нь батлагдсан:** deploy-ийн ӨМНӨХ backup vs live DB-г
  бүтнээр нь харьцуулахад `category`/`status`/`manually_edited`/`amount`/
  `excluded_from_budget` талбаруудад **зөрүүтэй мөр 0**, anchor үлдэгдэл ба мөрийн
  тоо ижил (988,369.73₮ / 1,123).
- Owner-ийн Gmail холболт **`active`** (өмнөх `reauth_needed` арилсан); deploy-ийн дараа
  listener `✅ Gmail IMAP холбогдлоо`, catch-up 0 (reload-ийн ~3 секундэд алдагдсан
  и-мэйл алга).
- Өмнөх ажлууд: EUR-г эх валютаар хадгалах, амьд FX ханш, үлдэгдлийн график + муж
  сонголт, өдөр тутмын зарлагын drill-down, Бодит зарцуулалт харах/засах горим.
- Хийгдээгүй/дараагийн боломж: `Insights` (Шийдвэр) таб placeholder хэвээр; хуучин ~1057
  гүйлгээний `account_balance` backfill хийгээгүй (тусдаа ажил); postgres миграц бэлэн боловч
  ашиглагдахгүй.

---

## 16. Нууцлал (repo нэг үе PUBLIC байсан)

Нууц утга (`.env`, `*.pem`, `credentials.json`, `*.local.env`, `*.sqlite`) ХЭЗЭЭ Ч
commit хийхгүй — `.gitignore`-оор хамгаалагдсан. Шинэ нууц файл нэмэхээсээ өмнө
`git check-ignore <файл>`-оор ЗААВАЛ шалга. Кодод бодит санхүүгийн дүн, и-мэйл, серверийн
IP/SSH зам бичигдэхгүй.
