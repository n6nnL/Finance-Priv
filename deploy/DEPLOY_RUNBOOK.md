# Deploy Runbook — golomt bank санхүү

> **Production: Railway** (2026-12-03-аас). Домейн `https://yourfinance.up.railway.app`.
> AWS EC2 нь **rollback-ийн зам** болж standby-д байна (§7).
>
> **Бодит нууц утга энд БАЙХГҮЙ.** AWS-ийн host/user/path/domain нь gitignore хийсэн
> [`deploy/.deploy.local.env`](.deploy.local.env)-д. Анхны серверийн суулгацыг
> [`../DEPLOYMENT.md`](../DEPLOYMENT.md)-аас үз (AWS-ийн түүхэн заавар).

## 1. Архитектур (товч)

Нэг repo, 4 pm2 процесс ([`../ecosystem.config.cjs`](../ecosystem.config.cjs)):

- **bank-listener** (`src/index.js`, cwd=repo root) — multi-tenant Gmail IMAP IDLE listener
  (хэрэглэгч бүрийн inbox тусад нь, `src/accounts.js`+`src/manager.js`) → parse → categorize →
  API руу POST (`userId`-тэй).
- **bank-api** (`api/server.js`, cwd=`api/`) — Express API. **`dashboard/dist`-г static-аар
  serve хийдэг** тул фронт+бэк нэг origin (`:3000`).
- **bank-discord** (`discord/bot.js`, cwd=`discord/`) — Discord мэдэгдэл/ангилал bot, **зөвхөн owner**.
- **bank-telegram** (`telegram/bot.js`, cwd=`telegram/`) — Telegram мэдэгдэл/ангилал/linking bot,
  **бүх хэрэглэгч** (multi-tenant).

**Railway-д** дөрвүүлээ **нэг container** дотор `pm2-runtime`-аар ажиллана
([`../Dockerfile`](../Dockerfile) → [`../docker-entrypoint.sh`](../docker-entrypoint.sh)).
Reverse proxy ХЭРЭГГҮЙ — Railway edge нь шууд `:3000` рүү. Node **24**
(`node:sqlite`-д 22.5+ ЗААВАЛ).

| Юу | Хаана |
|---|---|
| Service | `Finance-Priv` · project `superb-encouragement` · env `production` |
| Домейн | `https://yourfinance.up.railway.app` (targetPort **3000**) |
| Volume | `finance-priv-volume` → **`/data`** (500 MB) |
| API DB | `/data/transactions.sqlite` |
| Listener DB | `/data/listener.sqlite` |
| Bot state | `/data/discord-state.json`, `/data/telegram-state.json` |
| Нууц утга | `APP_ENV_BUNDLE_B64` variable (§4) |

⚠️ **`/data`-аас ГАДНА бичсэн бүхэн deploy бүрт АЛДАГДАНА** (container filesystem шинэ).

## 2. CLI бэлтгэл (Windows)

```powershell
npm install -g @railway/cli
```

⚠️ **PowerShell ExecutionPolicy `Restricted`** бол `.ps1` shim блоклогдоно
(`railway : ... cannot be loaded because running scripts is disabled`).
Шийдэл — **`.cmd` shim-ээр дууд**:

```powershell
& "$env:APPDATA\npm\railway.cmd" login
```

```powershell
& "$env:APPDATA\npm\railway.cmd" status
```

⚠️ **Git Bash-ийн MSYS зам хөрвүүлэлт** нь `/data` гэх remote замыг
`C:/Program Files/Git/data` болгож эвддэг. Volume командуудад: **remote** замд
`MSYS_NO_PATHCONV=1`, **локал** замд Windows хэлбэр (`D:/...`) — хоёуланг хамт.

## 3. Код deploy (түгээмэл тохиолдол)

```bash
git push origin main
```

Railway-ийн GitHub trigger автоматаар Docker build → шинэ deploy хийнэ.
Dashboard-only өөрчлөлт ч **ижил замаар** (`scp dist` гэж байхаа БОЛЬСОН).

⚠️ **Zero-downtime БАЙХГҮЙ:** нэг volume хоёр container-д зэрэг mount болохгүй тул
Railway хуучныг зогсоосны ДАРАА шинийг асаана → **~30-60 сек тасалдал**. Тэр
хугацаанд ирсэн и-мэйлийг listener дахин асахдаа **catch-up**-аар нөхнө (лог дээр
`Catch-up эхэллээ` / `Catch-up дууслаа`).

Лог харах (trial дээр 7 хоног хадгалагдана):

```powershell
& "$env:APPDATA\npm\railway.cmd" logs --service Finance-Priv
```

> **API restart дээр идемпотент миграц автоматаар ажиллана** (жишээ: `manually_edited`
> багана нэмэгдэх). Схем хөндөх deploy-ийн ӨМНӨ §6-аар DB backup хий.

## 4. Орчны хувьсагч солих — `APP_ENV_BUNDLE_B64`

Railway-ийн service variable нь контейнерт **системийн env** болж ирдэг.
`config/loadEnv.js` нь `process.env[key] === undefined` үед л файлаас бичдэг →
**систем env ҮРГЭЛЖ дийлнэ**. Гэтэл `DB_PATH` нь root (`listener.sqlite`) ба
`api/.env` (`transactions.sqlite`) дээр **ӨӨР байх ЁСТОЙ**.

> ⚠️ **Аппын тохиргоог service-level variable-аар ХЭЗЭЭ Ч бүү тавь.**
> Тэнд ЗӨВХӨН `PORT` ба `APP_ENV_BUNDLE_B64` хоёр байна.

`APP_ENV_BUNDLE_B64` = `.env` + `api/.env` хоёрыг агуулсан `tar.gz`-ийн base64.
Entrypoint нь түүнийг `/app`-д задалж (зөвхөн файлын **НЭРийг** логдоно), `chmod 600`
тавиад pm2-г асаана. **Бундл байхгүй бол → maintenance mode** (`sleep infinity`).

**Дэс дараалал:**

1. Локал `.env` / `api/.env`-ээ засна (`D:\golomt-migration-backup\<TS>\aws\` нь live-тай
   ижил эх хувь).
2. Бундлыг шинээр үүсгэнэ — `--out` нь **repo-гаас ГАДНА** байх ёстой (скрипт шалгана):

```bash
node scripts/railway-env-bundle.mjs --src "D:/golomt-migration-backup/<TS>/aws" --out "D:/golomt-migration-backup/<TS>" --domain yourfinance.up.railway.app
```

3. Variable тавина — утгыг **файлаас хувьсагчид уншиж** дамжуул, терминалд БҮҮ хэвлэ:

```powershell
$b64 = (Get-Content -Raw 'D:\golomt-migration-backup\<TS>\app-env-bundle.tar.gz.b64').Trim(); & "$env:APPDATA\npm\railway.cmd" variables --service Finance-Priv --environment production --set "APP_ENV_BUNDLE_B64=$b64" | Out-Null
```

4. Railway автоматаар redeploy хийнэ. §5-аар шалга.

## 5. Verify (deploy бүрийн дараа)

```powershell
& "$env:APPDATA\npm\railway.cmd" logs --service Finance-Priv
```

Лог дээр **бүгд** байх ёстой:

- `📦 env бундл задарлаа` → `.env`, `api/.env`
- `PM2 log: App [bank-listener:0] online` × **4 процесс**
- `🚀 Bank Transactions API эхэллээ` · `"port":3000` · `"db":"/data/transactions.sqlite"`
- `✅ Gmail IMAP холбогдлоо` + `Catch-up дууслаа`
- `Telegram bot эхэллээ (long polling)` · `Discord bot нэвтэрлээ`
- restart loop БАЙХГҮЙ

HTTP:

```powershell
Invoke-RestMethod https://yourfinance.up.railway.app/health
```

```powershell
(Invoke-WebRequest https://yourfinance.up.railway.app/ -UseBasicParsing).StatusCode
```

⚠️ **`/api/health` БАЙХГҮЙ** — бодит route нь **`/health`**. Мөн SPA fallback нь `/api` ба
`/health`-ээс бусад БҮХ замд `index.html` буцаадаг тул **байхгүй файл ч 200 буцаана** —
файл байгаа эсэхийг **хэмжээ/агуулгаар** шалга, зөвхөн status code-оор БИШ.

## 6. DB backup / restore (volume)

⚠️ **Trial plan дээр Railway-ийн volume backup БАЙХГҮЙ** (`maxBackupsCount: 0`) —
гарын backup нь цорын ганц баталгаа.

**Татах** (remote замд `MSYS_NO_PATHCONV=1`, локал замд `D:/...`):

```bash
MSYS_NO_PATHCONV=1 railway volume files download --volume finance-priv-volume /transactions.sqlite "D:/golomt-migration-backup/$(date +%Y%m%d-%H%M)/transactions.sqlite"
```

**Шалгах** (локалд, `node:sqlite`-ээр):

```bash
node -e "const{DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});console.log(d.prepare('PRAGMA integrity_check').get());console.log(d.prepare('SELECT COUNT(*) c FROM transactions').get());" "D:/.../transactions.sqlite"
```

**Буцааж хийх (restore):** ЭХЛЭЭД maintenance mode болго (§7-ийн 1 дүгээр алхам), тэгж
процессууд DB-г хаасны дараа upload хий — эс бөгөөс ажиллаж байгаа апп дээр файл
дарагдаж **өгөгдөл гэмтэнэ**:

```bash
MSYS_NO_PATHCONV=1 railway volume files upload --volume finance-priv-volume "D:/.../transactions.sqlite" /transactions.sqlite
```

⚠️ `railway volume files delete`-ийг **хүн өөрөө** ажиллуулах шаардлагатай (agent-д
хориотой).

## 7. Rollback → AWS EC2 (standby)

AWS дээрх апп **хэвээр суусан**, pm2 нь **зогссон**. DuckDNS нь
`golomt-fin.duckdns.org`-ыг **ХЭВЭЭР AWS рүү** чиглүүлж байна → DNS хөндөх шаардлагагүй.

1. **Railway-г унтраа** — `APP_ENV_BUNDLE_B64` variable-ыг УСТГА → maintenance mode:

```powershell
& "$env:APPDATA\npm\railway.cmd" variables --service Finance-Priv --environment production --remove APP_ENV_BUNDLE_B64
```

2. **AWS-ийг аса:**

```bash
source deploy/.deploy.local.env
ssh -i "$DEPLOY_SSH_KEY" "$DEPLOY_USER@$DEPLOY_HOST" "pm2 start all && pm2 status"
```

3. Шалга: `curl -s https://$DEPLOY_DOMAIN/health` → `{"status":"ok"}`.

⚠️ **AWS ба Railway-ийн listener/bot-ууд ЗЭРЭГ ажиллаж БОЛОХГҮЙ** — Telegram 409
conflict, Discord давхар мэдэгдэл, Gmail давхар ingest болно. **Нэг нь л амьд байна.**

⚠️ **EC2 2026-12-09-д зогсоно** — rollback-ийн цонх түүнээс өмнө.

## 8. Gotcha-ууд

### Railway

- **Deploy "SUCCESS" ч апп ажиллахгүй** → `APP_ENV_BUNDLE_B64` байхгүй (maintenance mode).
  ХАМГИЙН ТҮРҮҮНД үүнийг шалга.
- **Домейн 502** → `PORT` эсвэл домейны `targetPort` 3000 биш. Хоёуланг тавь:
  `railway domain update yourfinance.up.railway.app --port 3000`.
- **`railway ssh` өлгөгддөг** (2026-12-03, key зөв бүртгэгдсэн ч). Volume-ийг шалгах
  бодит зам нь §6-ийн download → локал `integrity_check`.
- **`railway.json` deprecated, 2027-01-01-д хүчингүй** → `.railway/railway.ts`
  (`railway config migrate`).
- **Контейнер 1 GB RAM** (trial). pm2-ийн `max_memory_restart` нийлбэр нь яг 1000 MB =
  хязгаартай тэнцүү → pm2 аль нэгийг restart хийхээс ӨМНӨ контейнер OOM болох теоретик
  эрсдэл. Бодит хэрэглээ ~259 MB.
- **`Dockerfile`-ийн build stage `config/`-г ЗААВАЛ хуулна** — `dashboard/src` нь
  `../../../config/*.js`-г импортлодог тул хуулахгүй бол build унана.
- **`tzdata` + `ENV TZ=Asia/Ulaanbaatar`-ыг УСТГАХГҮЙ** — `budgetCycle.js` процессийн
  timezone-д найддаг.

### Апп (платформоос хамаарахгүй)

- **Хоёр API key таарах ёстой:** root `./.env`-ийн `WEBSITE_API_KEY` ↔ `api/.env`-ийн
  `LISTENER_API_KEY`. Таарахгүй бол dashboard/listener 401.
- **`TOKEN_ENC_KEY` (root `.env` БА `api/.env`, ЯГ ИЖИЛ) — ЗААВАЛ.** Gmail/Calendar refresh
  token-ыг DB-д шифрлэхэд. Байхгүй бол `bank-api` асахгүй. Үүсгэх:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. **Дараа нь
  сольж БОЛОХГҮЙ** (хадгалагдсан token тайлагдахаа болино).
- **`JWT_SECRET` (root `.env` БА `api/.env`, ЯГ ИЖИЛ) — ЗААВАЛ.** `bank-telegram` энэ
  секретээр хэрэглэгчийн өмнөөс богино хугацаат access token mint хийдэг. Таарахгүй бол
  Telegram-ийн ангиллын товч бүгд 401.
- **`TELEGRAM_BOT_TOKEN` (root `.env`)** — @BotFather-аас. `bank-telegram` эхлэхдээ
  шалгана, дутуу бол process шууд унтарна (restart loop).
- **`OAUTH_REDIRECT_URI` (root) нь desktop client-ийн loopback** (`localhost:53682`) —
  домейн сольсон ч **ХЭВЭЭР**. Desktop-type client нь https redirect хүлээж авдаггүй (§7.2).
- **OAuth refresh token** root `./.env`-ийн `GMAIL_REFRESH_TOKEN`-д (legacy — зөвхөн
  owner-ийн анхны seed; шинэ хэрэглэгч бүр dashboard-аас өөрийн Gmail-аа холбоно).
  Google цуцалбал listener `invalid_grant`-аар тухайн хэрэглэгчийг `reauth_needed` болгоно
  (бусдад нөлөөгүй) → Settings-ээс дахин холбоно.
- **API + listener-ийг ХАМТ deploy хий** — шинэ API (`userId` заавал) хуучин listener-ийн
  push-ийг 400-аар reject хийнэ. Railway-д хоёулаа нэг image-д тул **автоматаар биелдэг**.

### AWS-ийн үеийн (rollback-д хэрэгтэй бол)

- **`git pull --ff-only` abort болдог** — серверт commit хийгээгүй локал өөрчлөлт байвал.
  `git diff <file>` → upstream-д орсон бол `git checkout -- <file>` → pull.
- **Серверийн git remote нь SSH** (deploy key); локал нь HTTPS → эхлээд GitHub руу push.
- ⚠️ **`pm2 reload A B` нь ЗӨВХӨН ЭХНИЙХИЙГ reload хийдэг** (тэр серверийн pm2 хувилбар
  дээр батлагдсан). Тус тусад нь дууд, дараа нь `pm2 status`-аар хоёуланд нь uptime
  тэглэгдсэнийг шалга.
- Nginx загвар: [`nginx-bank.conf`](nginx-bank.conf). DuckDNS cron:
  [`duckdns-update.sh.example`](duckdns-update.sh.example).
- AWS Security Group-д 80/443 нээлттэй байх ёстой (ufw-ээс тусдаа).
