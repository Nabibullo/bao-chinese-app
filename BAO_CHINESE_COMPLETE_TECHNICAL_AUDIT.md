# BAO CHINESE — Complete Technical Audit

**Дата аудита:** 2026-12-25  
**Режим:** read-only. Исходный код, база `storage/bao.db`, зависимости и Git-история не изменялись. Создан только этот файл отчёта. Деплой и публикация не выполнялись.  
**Среда:** Node.js `v24.22.1`, npm `11.19.1`, ОС Linux. Проект: `/workspace/chats/df73b20408016b4d9296d433`, ветка `main`, HEAD `09b27d4`.

---

## 0. Как проводился аудит и ограничения

Что проверено фактически:

- прочитаны `server.mjs`, `server/store.mjs`, `server/mailer.mjs`, `server/payments.mjs`, `server/tabular.mjs`, `bao.js`, `scripts/build-static.mjs`, `scripts/static-site/site.js`, `scripts/owner-recovery.mjs`, `scripts/test-smtp.mjs`, конфигурации и документация;
- база `storage/bao.db` проверена через `node:sqlite` в режиме `readOnly`; пароли, токены и значения секретов не выводились;
- выполнены безопасные HTTP-запросы к работающему серверу на `127.0.0.1:3000`;
- функциональные проверки доступа и прав выполнены на **временной копии** базы в `/tmp` с отдельным сервером на порту `3999`; временная копия удалена;
- статическая сборка `docs/` проверена скриптом: 540 страниц уроков, ссылки, признаки Premium-контента;
- экран входа/регистрации/первого шага восстановления проверен в браузере на живом сервере; мобильная ширина 390 px проверена для экрана входа;
- Git проверен на состояние, ветки, синхронизацию, игнорируемые файлы и секреты в истории.

Что **не** проверялось или проверено только по коду:

- реальная отправка письма через Gmail: нет `GMAIL_USER`/`GMAIL_APP_PASSWORD` в окружении, `npm run smtp:test` завершился с кодом 2;
- реальный вход владельца и интерактивное прохождение всех 9 разделов админки в браузере не выполнялись; админские read-only API проверены на временной копии, интерфейс — по коду;
- платёжные Paddle/Alif сценарии не проверялись: провайдеры не настроены, действует `freeMode=true`;
- реальные Chrome/Edge/Safari на разных устройствах не запускались; проверка совместимости основана на коде и одном Chromium-подобном браузере;
- нагрузочного тестирования и аудита зависимостей через внешние сервисы не было;
- 2FA владельца с реальным приложением-аутентификатором не проверялась;
- изображения в `screenshots/` не проверялись попиксельно на наличие старых тестовых данных.

---

## 1. Executive Summary

### Факты

- Проект — единое Node.js-приложение (`server.mjs`, 789 строк, 73 API-маршрута) с SQLite-базой и статическим фронтендом в `docs/` (549 HTML-файлов, 540 страниц уроков, 4,66 МБ).
- В базе: **3 пользователя** (1 владелец `admin`, 2 активных `student`), **540 уроков**, **5 400 слов**, **5 400 связей урок-слово**, 1 запись прогресса, 7 сессий, 28 записей аудита, 1 тариф `premium_monthly` ($6.50/мес). Подписок, платежей, ручных грантов и кодов восстановления сейчас нет.
- `PRAGMA integrity_check` → `ok`; `PRAGMA foreign_key_check` → пусто; сирот в `lesson_words` нет; в каждом уроке ровно 10 слов.
- Статическая сборка `docs/` не содержит Premium-контент: 15 бесплатных уроков HSK 1 (№1–15) с полным содержимым, 525 Premium-страниц только с paywall; 17 531 локальная ссылка, битых 0; маркеров `lesson-data`, `word-card`, `data-speak` в Premium-страницах 0.
- Текущий `freeMode` на реальном сервере: **`true`** (`/api/health` → `freeMode: true`). Это открывает все 540 уроков любому вошедшему пользователю и отключает платежи.
- Главные расхождения с требованиями:
  1. **Правило бесплатного доступа в API/БД не совпадает с требованием.** В БД `is_premium=0` у всех 30 уроков HSK 1, у уроков 1–5 HSK 2 и у урока 1 каждого HSK 3–6. При выключенном `freeMode` API отдаёт эти уроки бесплатно. Требование «первые 15 HSK 1 бесплатны, остальные HSK 1 и HSK 2–6 закрыты» в API не enforced.
  2. **Опубликованность урока не проверяется при прямом доступе.** После снятия `is_published` урок всё равно открывается ученику по `GET /api/lessons/:id`.
  3. **Gmail SMTP не настроен и реальное письмо не отправлено.** Код готов, но `email.configured=false`.
  4. **GitHub Pages workflow добавлен, но запуск упал:** `Get Pages site failed. Not Found` — Pages не включён/не настроен на `GitHub Actions`. В `docs/assets/site-config.js` сейчас `apiBase:""`.
  5. Есть утечка части Premium-материала через API: `GET /api/curriculum` возвращает `firstWords` (до 3 слов) для **всех** уроков, включая закрытые; при выключенном `freeMode` бесплатный пользователь получает все 300 слов HSK 1 через `/api/vocabulary` (включая слова уроков 16–30).
- Пароли: `scrypt` с 16-байтной солью, 64-байтный хеш, сравнение `timingSafeEqual`. В базе 3 хеша вида `scrypt$…` длиной 168 символов; открытых паролей нет.
- В `storage/initial-admin.txt` лежит старый начальный пароль; проверено без вывода значения: **он больше не подходит к текущему хешу владельца**. Файл всё ещё хранится в `storage/` и должен быть удалён перед переносом volume.
- Секретов в отслеживаемых Git-файлах и в истории Git не найдено: `.env`, `storage/`, `*.db`, `initial-admin.txt` никогда не были отслеживаемыми; `.env.local` содержит только переменную GitHub-токена, которая приложением не читается (само значение не выводилось).

### Итоговая оценка готовности

| Область | Готовность | Комментарий |
|---|---|---|
| Frontend вход / регистрация / forgot UI | Готово | Экран входа, вкладка регистрации, шаг 1 восстановления, 390 px — проверено в браузере |
| Основной frontend (уроки, тренажёр, кабинет) | Работает по коду/API | Полный интерактив под учеником в этом аудите не прогонялся |
| Backend API и авторизация | Работает | 401 без сессии, 403 для студента в админке, 200 для владельца на временной копии |
| Доступ Free/Premium по требованию | **Не готово** | Флаги уроков и `freeMode` не соответствуют требованию |
| Восстановление пароля (код) | Готово | Логика, лимиты, TTL, хеширование, отзыв сессий реализованы |
| Реальный Gmail | **Не проверено** | Нет credentials; письмо не отправлялось |
| Admin Dashboard (9 разделов) | Реализовано | Все 9 разделов есть в UI и API; платежи/2FA реально не прогонялись |
| Static `docs/` | Готово по содержимому | Утечек Premium-контента не найдено; не опубликовано |
| GitHub Pages | **Не готово к публикации** | Pages не включён; `BAO_PUBLIC_URL` не задан; workflow упал |
| Railway / production | **Не развёрнуто** | Нет публичного URL, Gmail, переноса БД и настройки env |
| Платежи Paddle/Alif | Частично / выключено | Код есть, провайдеры не настроены, `freeMode=true` блокирует оплату |

---

## 2. Полная архитектура проекта

### Компоненты

| Компонент | Файлы | Назначение |
|---|---|---|
| HTTP-сервер и API | `server.mjs` | Маршрутизация, CORS, cookies, проверка сессии и владельца, статика основного приложения, 73 маршрута |
| Хранилище и бизнес-логика | `server/store.mjs` | SQLite-схема, миграции добавлением колонок, пользователи, сессии, уроки, прогресс, Premium-гры, аудит, 2FA, восстановление пароля |
| Почта | `server/mailer.mjs` | Nodemailer + Gmail SMTP, HTML/текст письма, проверка соединения |
| Платежи | `server/payments.mjs` | Paddle Billing, Alif Acquiring, webhook-проверка, продление, отмена, планировщик |
| Таблицы CSV/XLSX | `server/tabular.mjs` | Импорт словаря/выплат, экспорт CSV |
| Основной SPA | `index.html`, `bao.js`, `bao.css` | Личный кабинет, уроки, тренажёр, Premium, профиль, админка |
| Генератор статики | `scripts/build-static.mjs`, `scripts/static-site/*` | Генерация `docs/`: публичные страницы, `site-config.js`, `site.js`, `site.css` |
| Служебные скрипты | `scripts/owner-recovery.mjs`, `scripts/test-smtp.mjs`, `scripts/translate-seed.mjs` | Восстановление владельца, проверка SMTP, подготовка seed-переводов |
| База | `storage/bao.db` | SQLite WAL, 20 таблиц + `sqlite_sequence` |
| Статика | `docs/` | 540 уроков, 6 уровней, главная, Premium, success, ассеты |
| Деплой | `railway.json`, `.nvmrc`, `DEPLOYMENT.md`, `.github/workflows/pages.yml`, `deploy/github-pages.yml` | Railway backend, GitHub Pages/Netlify static, env-переменные |

### Потоки данных

1. **Основное приложение:** пользователь открывает `http://HOST:PORT/` → получает `index.html` → `bao.js` вызывает `GET /api/me` → при отсутствии сессии показывает экран входа. Вход/регистрация/сброс пароля идут через `/api/auth/*`; cookie `bao_session` — `HttpOnly`. Уроки, прогресс, Premium и админка работают только через API того же origin.
2. **Статический сайт:** `docs/` генерируется из SQLite (`npm run build:site`) и публикуется на GitHub Pages/Netlify. В нём только бесплатные 15 уроков HSK 1 и paywall-заглушки. `docs/assets/site.js` хранит прогресс бесплатных уроков в `localStorage` (`bao_static_progress_v1`), а логин/статус Premium проверяет через `GET /api/me` с `credentials:'include'` по адресу из `window.BAO_CONFIG.apiBase`.
3. **Восстановление пароля:** `bao.js` → `/api/auth/password-reset/request` → запись в `password_reset_requests` (persistent throttle) → код в `password_reset_codes` как scrypt-хеш → асинхронная отправка письма → verify → resetToken (хранится только в памяти вкладки) → confirm → смена `password_hash`, удаление сессий/кодов/токенов.
4. **Платежи:** Paddle checkout → webhook `/api/webhooks/paddle` с проверкой HMAC-подписи и timestamp → проверка транзакции через API Paddle → активация подписки. Alif callback проверяется через `/checktxn`; recurring Alif отключён. При `freeMode=true` checkout, payment proof и webhooks возвращают `FREE_MODE`/`503`.
5. **Админка:** все `/api/admin/*` требуют сессию и `isOwner(user)` по email `qnabibullo@gmail.com`. Роль `role` в БД не является достаточным условием: проверяется именно email.

---

## 3. Полная структура файлов

Ниже — отслеживаемые файлы и ключевые каталоги; `node_modules/`, `storage/` и `.env.local` не отслеживаются Git.

```text
.
├── .env.local                         # не в Git; содержит только GitHub-токен, приложением не читается
├── .gitignore                         # storage/, *.db, .env, .env.*, node_modules/
├── .nvmrc                             # 24
├── .github/
│   ├── COMMITTERS
│   └── workflows/pages.yml            # GitHub Pages workflow (добавлен в 09b27d4)
├── DEPLOYMENT.md                      # инструкция Railway + Pages/Netlify + Gmail
├── PRODUCTION_AUDIT.md                # старый аудит; часть утверждений устарела
├── README.md                          # только "# BAO-CHINESE"
├── analysis-deployment.md             # старые заметки о деплое (упоминает другой repo/URL)
├── facts-recovery-plan.md             # старые заметки восстановления
├── keys-check.md                      # старые заметки о токене (без значения)
├── seo-summary.md
├── index.html                         # точка входа SPA (Railway)
├── bao.js                             # SPA, 2387 строк
├── bao.css                            # стили SPA, 63 КБ
├── app.js, styles.css, data.js, data/ # не используются в index.html/bao.js; старый код/данные
├── favicon.svg, manifest.webmanifest
├── package.json, package-lock.json    # exceljs, nodemailer
├── railway.json                       # NIXPACKS, startCommand, healthcheck
├── deploy/github-pages.yml            # копия workflow-шаблона
├── server.mjs                         # HTTP/API, 789 строк
├── server/
│   ├── store.mjs                      # 1832 строки
│   ├── mailer.mjs
│   ├── payments.mjs                   # 538 строк
│   └── tabular.mjs
├── scripts/
│   ├── build-static.mjs               # 611 строк
│   ├── owner-recovery.mjs
│   ├── test-smtp.mjs
│   ├── translate-seed.mjs
│   └── static-site/{config.mjs,site.js,site.css}
├── assets/
│   ├── favicon.svg, mascot.svg
│   ├── fonts/ (6 woff2)
│   └── mascot/ (7 webp)
├── seed/                              # hsk3_level_1..6 .csv/.seed.json (6.5 МБ)
├── screenshots/                       # 29 PNG, 5.0 МБ (старые скриншоты)
├── docs/                              # сгенерированный статический сайт
│   ├── index.html
│   ├── hsk-1.html … hsk-6.html
│   ├── premium.html, premium-success.html
│   ├── robots.txt, manifest.webmanifest, favicon.svg
│   ├── assets/{site-config.js,site.js,site.css,fonts/,mascot/}
│   └── lessons/hsk1-01.html … hsk6-180.html   # 540 файлов
└── storage/                           # НЕ в Git
    ├── bao.db, bao.db-wal, bao.db-shm
    ├── .app_key                       # режим 600, ключ шифрования настроек
    ├── initial-admin.txt              # режим 600, старый пароль (не подходит к текущему хешу)
    ├── backups/                       # старая копия БД и WAL/SHM
    └── proofs/                        # скриншоты оплат (сейчас пусто)
```

**Размеры:** `docs/` — 4,66 МБ (568 файлов), `assets/` — 209 КБ, `storage/` — 9,8 МБ, `screenshots/` — 5,0 МБ, `seed/` — 6,5 МБ, `.git` — 512 КБ (по `du`, без `node_modules`).

---

## 4. Frontend Analysis

### 4.1 Основные экраны и функции

| Функция | Состояние | Что подтверждено |
|---|---|---|
| Главная страница приложения (`#/home`) | Реализовано | `screenHome()` загружает `/api/curriculum` и `/api/me`, показывает приветствие, XP/серию, прогресс по 6 уровням, достижения, CTA, блок Premium/Free Mode |
| Регистрация | Реализовано | Форма `#register-form`; `POST /api/auth/register`; пароль min 8; сервер всегда создаёт `student`, кроме owner email; в браузере вкладка открывается |
| Авторизация | Реализовано | Форма `#login-form`; `POST /api/auth/login`; 2FA-шаг для владельца; cookie `HttpOnly`; в браузере экран входа работает |
| Forgot Password | Реализовано | Ссылка `Forgot Password?` на экране входа; шаг 1 `Enter Email` проверен в браузере; 4 шага, таймер, Resend, индикатор пароля — в `bao.js` 2063–2205 |
| Личный кабинет (`#/profile`) | Реализовано | Профиль (имя, язык), смена пароля, статус подписки, уведомления, выход; смена пароля через `PATCH /api/me` |
| HSK 1–6 (`#/learn/:level`) | Реализовано | `screenLearn()`; карточки уроков; для закрытых уроков бейдж Premium; сейчас в free mode все открыты |
| 540 уроков | Реализовано | API `/api/lessons/:id` строит 10 упражнений из БД; всего 540 уроков по 10 слов; статически — 540 HTML, но 525 из них paywall |
| Тренажёр | Реализовано | 4 типа заданий: выбор перевода, выбор пиньиня, аудио-выбор, ввод пиньиня; ответы отправляются в `POST /api/lessons/:id/complete`; балл, XP, прогресс |
| Система прогресса | Работает | Основное приложение: таблицы `lesson_progress`, `user_stats` на сервере; статические бесплатные уроки: `localStorage` (только для 15 бесплатных страниц) |
| Аудиопроизношение | **Частично** | Используется Web Speech API (`speechSynthesis`, `zh-CN`), своих аудиофайлов нет: `audio_url` заполнен у **0 из 5400** слов. Работает только если в браузере/ОС есть китайский голос; без него — toast об отсутствии озвучки |
| Мобильная адаптация | Реализовано | Media queries в `bao.css` на 1080/900/560 px и в `site.css` на 860/640 px; экран входа при 390 px: ширина без горизонтального переполнения (`scrollWidth - innerWidth = -15`) |
| Instagram / Telegram | Реализовано в статике | Ссылки и кнопки в `scripts/static-site/config.mjs` (`nabibullo_china`), выводятся на статических страницах; в SPA отдельного блока соцсетей не найдено |
| Free / Premium интерфейс | Частично | Free Mode баннеры, paywall-карточки, статус подписки и checkout-card есть. Реальные платежи не подключены; при `freeMode=true` показывается «всё открыто», checkout скрыт |
| Админка (`#/admin`) | Реализовано | Проверка `state.me.isAdmin` в UI + серверная проверка; 9 вкладок; подробнее в разделе 7 |
| Языки | Частично | Только `tg` и `ru`; английских/китайских строк интерфейса нет (кроме названий Step 1–4, кнопок `Send Code`, `Resend Code`, `Forgot Password?`). Язык хранится в `localStorage` `bao_lang` |
| PWA / офлайн | Частично | Есть `manifest.webmanifest`, но нет service worker; при потере сети SPA показывает ошибку, статические страницы без кэша браузера не открываются |

### 4.2 Проверенные UI-факты (живой сервер, порт 3000)

- Заголовок вкладки: `BAO CHINESE — HSK 1–6`.
- На экране входа присутствуют `#login-form`, `#register-form`, кнопка `Forgot Password?`, переключатели `Тоҷикӣ` / `Русский`.
- Клик по `Forgot Password?` открывает форму шага 1: 4 индикатора шагов, активен шаг `1`, кнопка `Send Code`.
- Вкладка регистрации показывает поля имени, email, пароля.
- На ширине 390 px переполнения по горизонтали нет.
- Консольных ошибок при этих действиях не зафиксировано.
- **Не проверено в браузере в этом аудите:** прохождение всего 4-шагового сброса с реальным письмом, вход под учеником/владельцем, все экраны уроков, админка, Premium checkout.

### 4.3 Замечания по фронтенду

- `app.js`, `styles.css`, `data.js`, `data/*.js` не подключены в `index.html` и не используются `bao.js`; это мёртвый код/старые данные.
- В `bao.js` API-вызовы идут относительными путями (`fetch('/api/...', { credentials: 'same-origin' })`), поэтому SPA рассчитано только на тот же origin, где работает `server.mjs`. На GitHub Pages SPA не предназначено для размещения; там используется только `docs/`.
- При `freeMode=true` главная и экран Premium прямо сообщают, что открыты все 540 уроков; это противоречит тексту требований о 15 бесплатных уроках, если free mode не является временным режимом разработки.
- Форма входа/регистрации не имеет клиентской проверки максимальной длины пароля; сервер тоже ограничивает длину только для сброса (200), но не для регистрации и `PATCH /api/me`.
- В `errMsg()` есть дублирующиеся ключи `INVALID_EMAIL` и `BAD_CURRENT_PASSWORD`; последние переопределяют первые. На работу не влияет, но это признак неаккуратного кода.

---

## 5. Backend Analysis

### 5.1 Общая структура

- `server.mjs` создаёт HTTP-сервер на `0.0.0.0:PORT` (по умолчанию 3000), раздаёт SPA-файлы по белому списку и обрабатывает 73 маршрута `/api/*`.
- Тело запроса читается с лимитом 30 МБ; для JSON-маршрутов парсится `JSON.parse`, ошибка → `400 BAD_JSON`.
- После маршрута определяются `ctx.user` по сессии (Bearer или cookie), затем проверки `r.auth` (401 `UNAUTHENTICATED`) и `r.admin` (403 `FORBIDDEN`). Админ-проверка — `isOwner(user)` по email, а не по полю `role`.
- Ошибки: `HttpError` → JSON `{error, ...extra}`; недоисключённые → `500 INTERNAL_ERROR` с записью в серверный лог. Успешные ответы JSON — `Cache-Control: no-store`.
- Заголовки безопасности: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- CORS: `CORS_ORIGINS` — allowlist; при совпадении `Origin` ставятся `Access-Control-Allow-Origin`, `Access-Control-Allow-Credentials: true`, `Vary: Origin`; `OPTIONS` отвечает 204. Для чужого Origin заголовков CORS нет (проверено: `https://evil.example` → без `ACAO`).
- Cookie: `bao_session=token; Path=/; HttpOnly; SameSite=Lax|None; Max-Age=2592000; Secure` (Secure при HTTPS или cross-site).
- Статика: только `/index.html`, `/bao.js`, `/bao.css`, `/favicon.svg`, `/manifest.webmanifest`, `/assets/...`; `storage/`, `server.mjs`, `.env.local`, `docs/` с этого сервера возвращают 404 (проверено).

### 5.2 Важные API и состояние

| Метод и путь | Назначение | Состояние |
|---|---|---|
| `GET /api/health` | Healthcheck, `freeMode`, статус провайдеров, `email.configured` | 200; публичный; `email.configured=false` |
| `POST /api/auth/register` | Регистрация; всегда `student`, rate limit 20/10 мин на IP | Код есть; 201 на временной копии |
| `POST /api/auth/login` | Вход; 2FA-челлендж для владельца; rate limit 30/10 мин на IP | 200 для владельца на временной копии; 401 без/неверных данных |
| `POST /api/auth/2fa` | Проверка TOTP/резервного кода после пароля | Реализовано; на реальном владельце не проверялось |
| `POST /api/auth/logout` | Удаление текущей сессии и cookie | Реализовано |
| `POST /api/auth/password-reset/request` | Запрос кода; общий ответ для всех email | Реализовано; owner → generic-ответ, коды не создаются; SMTP не настроен |
| `POST /api/auth/password-reset/verify` | Проверка кода, выдача resetToken на 10 мин; IP-лимит 40/15 мин | Реализовано; в этом аудите не прогонялось полностью |
| `POST /api/auth/password-reset/confirm` | Смена пароля по resetToken; отзыв сессий и кодов | Реализовано |
| `GET /api/me` | Профиль, подписка, Premium, статистика, уведомления | 401 без сессии; 200 с сессией |
| `PATCH /api/me` | Имя, язык, смена пароля с текущим паролем | Реализовано; не отзывает другие сессии |
| `POST /api/notifications/read` | Отметить уведомления прочитанными | Реализовано |
| `GET /api/curriculum` | 6 уровней, уроки, прогресс, `firstWords` | 401 без сессии; **отдаёт `firstWords` и для закрытых уроков** |
| `GET /api/lessons/:id` | Урок и 10 упражнений; проверка `is_premium` | 401 без сессии; **не проверяет `is_published`** |
| `POST /api/lessons/:id/complete` | Проверка ответов, прогресс, XP | 401 без сессии; **не проверяет `is_published`**; проверка Premium по `lesson.is_premium` |
| `GET /api/vocabulary` | Словарь с пагинацией/поиском; для бесплатных — только `level=1` | 401 без сессии; **отдаёт все 300 слов HSK 1** при выключенном `freeMode` |
| `GET /api/subscription/payment-options` | Способы оплаты, провайдеры, подписка | Реализовано; провайдеры не настроены |
| `POST /api/subscription/checkout` | Создание Paddle checkout; consent обязателен | При `freeMode=true` → 403 `FREE_MODE`; Paddle/Alif не настроены |
| `POST /api/subscription/cancel` | Отмена подписки в конце периода | Реализовано; при `freeMode=true` → 403 |
| `POST /api/subscription/update-payment-method` | Обновление карты Paddle | Реализовано; не настроено |
| `GET/POST /api/payment-requests` | Заявки с скриншотом оплаты | POST заблокирован при `freeMode=true`; скриншоты до 5 МБ, JPG/PNG/WEBP/GIF |
| `POST /api/webhooks/paddle` | Проверка подписи Paddle, обработка событий | Реализовано; при `freeMode=true` → 503; не проверялось с реальным Paddle |
| `POST /api/webhooks/alif` | Callback Alif, проверка через `/checktxn` | Реализовано; при `freeMode=true` → 503; Alif recurring отключён |
| `GET /api/admin/*` (read-only: overview, students, subscriptions, payments, lessons, levels, analytics, audit, settings, grants, payment-requests) | Данные админки | 401 без сессии; 403 для student; 200 для owner на временной копии |
| `POST/PUT/DELETE /api/admin/*` | Управление учениками, грантами, курсом, словарём, провайдерами, 2FA, free mode, импорт/экспорт | Все требуют owner; изменения на реальной БД в этом аудите не выполнялись |
| `GET /api/admin/export/{payments,subscriptions,payouts}.csv` | CSV-отчёты | Требуют owner; CSV не защищён от формул |

### 5.3 Аутентификация, сессии, восстановление

- Сессия: 32 случайных байта → hex-токен в cookie/Bearer; в БД хранится только `sha256(token)`; срок 30 дней. Истёкшие сессии не удаляются фоновой задачей (сейчас в БД 7 записей, самые старые от 21.12.2026).
- Блокировка аккаунта удаляет все сессии; `getUserBySession` также проверяет `status='active'`.
- Владелец: `createUser` принудительно ставит `admin` только для `qnabibullo@gmail.com`; `initStore` при старте повышает владельца и понижает остальные роли до `student`; все админ-маршруты проверяют email владельца; сброс пароля владельца через веб заблокирован.
- 2FA владельца: TOTP (RFC 6238) без внешней зависимости, секрет и хеши резервных кодов шифруются в `settings` (`security.owner_2fa`), challenge живёт 10 минут, 5 попыток. В БД есть зашифрованная запись `security.owner_2fa`; её состояние в этом аудите не раскрывалось и не проверялось.
- Восстановление пароля: код 6 цифр, `crypto.randomInt`, scrypt-хеш с солью, TTL 10 минут; после verify код помечается использованным, выдаётся resetToken (32 байта, в БД sha256, TTL 10 минут); confirm меняет только `password_hash` и удаляет сессии/челленджи/коды. Повторное использование кода/токена отклоняется; новые коды инвалидируют старые.
- Rate limiting: `register` 20/10 мин, `login` 30/10 мин, `2fa` 20/10 мин, `reset-verify` 40/15 мин, `payment proof` 10/10 мин — всё в памяти процесса (`Map`), сбрасывается при рестарте и не очищается от старых ключей. Запросы сброса пароля дополнительно имеют постоянный лимит в `password_reset_requests`.
- `clientIp()` берёт первый адрес из `X-Forwarded-For` или `remoteAddress`. Если сервер доступен напрямую (не только за доверенным прокси), клиент может подделать IP для лимитов и аудита.

### 5.4 Обработка ошибок

- Ошибки валидации возвращают понятные коды (`INVALID_EMAIL`, `WEAK_PASSWORD`, `PREMIUM_REQUIRED`, `FORBIDDEN`, `RATE_LIMITED`, `PAYMENT_REQUIRED` и др.).
- 500-ошибки логируются в stdout с `console.error`, клиент получает только `INTERNAL_ERROR`.
- В письмах ошибки SMTP не показываются пользователю (общий ответ), но пишутся в audit как `auth.password_reset_mail_failed` с кодом ошибки; повторной очереди/ретраев нет.
- В `admin`-ошибках часть сообщений провайдеров может попадать в `detail`/audit; значения секретов маскируются (`MASK`).
- `process.on('SIGTERM'/'SIGINT')` закрывает сервер; планировщик `setInterval` с `unref`.

---

## 6. Database Analysis

### 6.1 Таблицы и связи

SQLite, файл `storage/bao.db`, WAL, `foreign_keys=ON`, `busy_timeout=5000`.

| Таблица | Назначение | Связи/индексы | Строк сейчас |
|---|---|---|---|
| `users` | Аккаунты | PK `id`; UNIQUE `email`; добавлены `status`, `last_login_at` | 3 |
| `sessions` | Сессии | PK `token_hash`; FK `user_id → users.id ON DELETE CASCADE` | 7 |
| `settings` | Настройки, JSON; часть зашифрована | PK `key`; 6 ключей | 6 |
| `plans` | Тарифы | PK `id`; UNIQUE `code` | 1 (`premium_monthly`, 650 USD cents) |
| `subscriptions` | Платные подписки Paddle/Alif/legacy manual | FK `user_id`, `plan_id`; индексы user/provider | 0 |
| `payments` | Платежи | FK `user_id`, `subscription_id`; уникальные provider txn/order | 0 |
| `payment_events` | События webhook | UNIQUE `(provider,event_id)` | 0 |
| `payouts` | Выплаты | UNIQUE `(provider,provider_payout_id)` | 0 |
| `vocabulary` | 5400 слов HSK 3.0 | UNIQUE `(curriculum,level,word_no)`; индекс level | 5400 |
| `lessons` | 540 уроков | UNIQUE `(curriculum,level,lesson_no)`; `is_custom` добавлен | 540 |
| `lesson_words` | Связь урок-слово (по 10) | PK `(lesson_id,vocabulary_id)`; FK с CASCADE | 5400 |
| `lesson_progress` | Прогресс ученика | PK `(user_id,lesson_id)`; FK CASCADE | 1 |
| `user_stats` | XP, серия, дневная цель | PK `user_id`; FK CASCADE | 3 |
| `notifications` | Уведомления | FK `user_id` CASCADE | 0 |
| `audit_logs` | Журнал действий | без FK (user_id может быть NULL/system) | 28 |
| `payment_requests` | Заявки с скриншотами | FK `user_id` CASCADE; индексы user/status | 0 |
| `manual_grants` | Ручные Premium-гранты владельца | FK `user_id` CASCADE; индексы user/status | 0 |
| `login_challenges` | 2FA-челленджи | PK `token_hash`; FK `user_id` CASCADE | 0 |
| `password_reset_codes` | Коды сброса и reset-токены | FK `user_id` CASCADE; индексы user/token | 0 |
| `password_reset_requests` | Persistent throttle (email_hash, IP) | индексы email_hash/created_at, ip/created_at | 0 |

### 6.2 Состояние данных

- Пользователи: id 1 — `student`, active; id 2 — `admin`, active, совпадает с `qnabibullo@gmail.com`; id 4 — `student`, active. Пароли — `scrypt$…` (168 символов), все три; id 3 отсутствует.
- Уроки по уровням: HSK 1 — 30, HSK 2 — 20, HSK 3 — 50, HSK 4 — 100, HSK 5 — 160, HSK 6 — 180; все 540 опубликованы (`is_published=1`).
- Слова по уровням: 300 / 200 / 500 / 1000 / 1600 / 1800 = 5400; во всех 5400 заполнены `ru`, `tg`, `en` и `example_zh`; `verified=0` у всех 5400; `audio_url` пуст у всех.
- Прогресс: 1 запись — пользователь id 2, HSK 1 урок 1, 90%, 1 попытка, завершён 21.12.2026.
- Аудит: 28 записей (входы, регистрации, обновления профиля, настройки провайдеров/бизнеса, bootstrap/owner role).
- Сессии: 7, созданы 21.12.2026, срок до 20.01.2027.
- `free_mode`: `GET /api/health` → `true`; в `settings` есть `platform.access`.
- Настройки: `provider.alif`, `provider.paddle`, `security.owner_2fa` зашифрованы (`encrypted=1`); остальные — открытый JSON. Значения секретов не выводились.

### 6.3 Критичное расхождение Premium-флагов

Фактические значения `lessons.is_premium=0` (бесплатные) в БД:

| Уровень | Бесплатные уроки в БД | Premium в БД | Требование |
|---|---|---|---|
| HSK 1 | **1–30 (все 30)** | 0 | только 1–15 |
| HSK 2 | **1–5** | 15 | все 20 Premium |
| HSK 3 | **1** | 49 | все 50 Premium |
| HSK 4 | **1** | 99 | все 100 Premium |
| HSK 5 | **1** | 159 | все 160 Premium |
| HSK 6 | **1** | 179 | все 180 Premium |

Причина в `ensureLessons()` (`server/store.mjs`): `const free = level === 1 || (level === 2 && no <= 5) || (level >= 3 && no === 1);`. Статический генератор использует другое правило: `isFreeLesson` = только HSK 1, уроки 1–15. Поэтому `docs/` соответствует требованию, а API/БД — нет. Дополнительно текущий `freeMode=true` открывает вообще все уроки и слова любому авторизованному пользователю.

### 6.4 Миграции и риски

- Схема создаётся через `CREATE TABLE IF NOT EXISTS`; миграции добавляют колонки `users.status`, `users.last_login_at`, `lessons.is_custom` только если их нет; новые таблицы сброса пароля создаются в той же схеме.
- Нет таблицы версий миграций/`PRAGMA user_version`, нет автоматических бэкапов и проверки целостности при старте.
- `seedVocabulary()` при наличии хотя бы одного слова в `vocabulary` сразу возвращает `{seeded:false}` и не вызывает `ensureLessons`; если уроки удалены/неполны, автоматического восстановления не будет.
- `ensureLessons()` пропускает урок, если количество слов совпадает (`currentCount === slice.length`), даже если состав слов изменился.
- В `storage/backups/` лежит старая копия БД (`bao-before-stages-2026-12-21.db`) и WAL/SHM; каталог `storage/` имеет права `700`, но внутри `bao.db` и бэкапы — `644`.
- `storage/initial-admin.txt` содержит начальный пароль; проверка без вывода значения: он **не совпадает** с текущим хешем владельца. Файл всё равно является лишним секретом и должен быть удалён перед деплоем.

---

## 7. Admin Dashboard Analysis

Во всех 9 разделах UI использует `ADMIN_TABS` в `bao.js`; серверные маршруты `/api/admin/*` требуют владельца. В проверке на временной копии под владельцем все read-only endpoints (`overview`, `students`, `subscriptions`, `payments`, `lessons`, `levels`, `analytics`, `audit`, `settings`, `grants`, `payment-requests`) вернули `200`; под студентом `/api/admin/overview` вернул `403`.

| # | Раздел | Что реализовано | Действия и API | Проверено | Проблемы |
|---|---|---|---|---|---|
| 1 | Overview | KPI: студенты, Premium, выручка, MRR, ARPU, ожидающие заявки; карточка Free Mode; график 14 дней; финансы; статус провайдеров; ссылки CSV | `GET /api/admin/overview`, `GET /api/admin/payment-requests?status=pending`, экспорт `payments.csv`, `subscriptions.csv`, `payouts.csv`; `PUT /api/admin/settings/free-mode` | API 200; UI по коду | Free mode сейчас включён; CSV не защищён от формул; `freeMode` можно случайно оставить включённым |
| 2 | Students | Поиск, фильтры (all/premium/free/manual/paid/blocked), XP, прогресс, дата регистрации; карточка ученика с историей прогресса, грантов, подписок, платежей, заявок | `GET /api/admin/students`, `GET /api/admin/students/:id`; `POST .../status`, `.../premium` (`activate|deactivate|set-expiry`), `.../return-to-free` | API 200; действия — по коду | `return-to-free` для Paddle сначала отменяет через провайдера, для Alif — только локально; UI-действия не кликались на реальной БД |
| 3 | Subscriptions | Два блока: ручные гранты (создание по email, пауза, возобновление, продление, отзыв, изменение даты) и платные подписки (продление/отмена, CSV, запуск планировщика) | `GET /api/admin/grants`, `POST /api/admin/grants`, `POST /api/admin/grants/:id/action` (`pause|resume|extend|set-expiry|revoke`), `GET /api/admin/subscriptions`, `POST /api/admin/subscriptions/:id/{cancel,extend}`, `POST /api/admin/scheduler/run` | API 200; логика грантов по коду | Ручных грантов и подписок в БД нет; Paddle-подписки нельзя продлить вручную (`PROVIDER_MANAGED`); пауза сохраняет срок при возобновлении |
| 4 | Payments | Вкладки «Платежи и заявки» / «Выплаты»; фильтр платежей; таблица заявок со скриншотами; approve/reject; импорт выплат CSV/XLSX; экспорт | `GET /api/admin/payments`, `GET /api/admin/payment-requests`, `GET .../:id/screenshot`, `POST .../:id/approve|reject`, `GET/POST /api/admin/payouts`, `POST /api/admin/payouts/import`, CSV | API 200; платежей/заявок/выплат в БД 0 | Реальные оплаты отключены; при `freeMode=true` студент не может отправить proof; approve начисляет Premium на 30 дней по умолчанию; скриншоты отдаются inline только админу (MIME проверяется по magic bytes) |
| 5 | Lessons Management | Подвкладки «Уроки» и «Словарь»; создание/редактирование/удаление уроков, изменение слов урока, доступ/публикация, создание/редактирование/удаление слов, импорт CSV/XLSX | `GET/POST /api/admin/lessons`, `GET/PUT/DELETE /api/admin/lessons/:id`, `PUT .../:id/words`, `PUT .../:id/access`, `GET/PUT/POST/DELETE /api/admin/vocabulary`, `POST /api/admin/vocabulary/import` | API 200; CRUD-код прочитан | Удаление урока каскадно удаляет `lesson_words`/прогресс; **снятие публикации не закрывает API урока** (см. F-02); кастомные уроки не пересоздаются; импорт меняет `verified=1` для всех импортированных строк |
| 6 | HSK Levels | 6 карточек: free/premium, published/hidden, студенты, средний балл; массовые кнопки «все бесплатно / все Premium / опубликовать / скрыть» | `GET /api/admin/levels`, `PUT /api/admin/levels/:level/access` | API 200; UI по коду | Массовые кнопки не защищают правило «HSK 1: 1–15 бесплатно»; статический `docs/` надо пересобирать отдельно |
| 7 | Analytics | Студенты (всего, новые, активные, Premium/Free, конверсия), обучение по уровням, топ-10 уроков, выручка всего/30 дней, графики регистраций/прохождений за 14 дней | `GET /api/admin/analytics?curriculum=` | API 200; UI по коду | Только чтение; нет экспорта; `students.total` включает заблокированных; часть данных будет нулевой при отсутствии активности |
| 8 | Audit Logs | Таблица последних 50 webhook-событий и последних 100 записей audit log: время, пользователь, действие, объект, meta (до 180 символов), IP | `GET /api/admin/audit` | API 200; в БД 28 записей | Нет фильтров/поиска/пагинации/экспорта; фиксированные лимиты 100/50; meta содержит email; нет политики хранения/ротации |
| 9 | Settings | Подвкладки «Провайдеры и система» / «Безопасность и 2FA»; настройки Alif, Paddle, retry policy, business profile, free mode; 2FA setup/enable/disable; журнал важных событий | `GET /api/admin/settings`, `PUT /api/admin/settings/{free-mode,providers/:provider,retry-policy,business}`, `GET /api/admin/security/2fa`, `POST .../2fa/{setup,enable,disable}`, `GET /api/admin/audit` | API 200; 2FA-код прочитан | Секреты маскируются `••••••••`; SMTP-настройки в UI отсутствуют (только env); 2FA-состояние реального владельца не проверялось; `freeMode` — главный риск |

---

## 8. Security Audit

### 8.1 Матрица проверок

| Контроль | Статус | Доказательство / комментарий |
|---|---|---|
| Premium content leakage в `docs/` | **PASS** | 525 Premium-страниц: 0 `lesson-data`, 0 `word-card`, 0 `data-speak`, 0 `trainer`, есть `premium-gate`; на страницах уровней HSK 2–6 0 образцов слов; `site-config.js` без слов; `site.js` без `BaoPremium` |
| Прямой доступ к закрытым урокам через API | **FAIL (частично)** | Premium-флаг проверяется, но: (1) неверные флаги free-уроков; (2) `freeMode=true` открывает всё; (3) `is_published` не проверяется — снятый с публикации урок отдаётся по ID |
| Утечка Premium-материалов через API | **FAIL (частично)** | `GET /api/curriculum` отдаёт `firstWords` (до 3 слов) для закрытых уроков; бесплатный пользователь при `freeMode=false` получает все 300 слов HSK 1 через `/api/vocabulary` |
| Защита API (auth) | **PASS** | `/api/me`, `/api/curriculum`, `/api/admin/*`, `/api/vocabulary`, `/api/lessons/1` без сессии → `401 UNAUTHENTICATED` |
| Проверка административных прав | **PASS** | `r.admin` проверяет `isOwner(user)` по `qnabibullo@gmail.com`; студент на `/api/admin/overview` → `403 FORBIDDEN`; UI проверяет `isAdmin`, но сервер не полагается на UI |
| Защита `OWNER_EMAIL` | **PASS (с оговоркой)** | Веб-сброс для владельца → generic-ответ, код не создаётся; вход возможен с 2FA; `owner:recover` только на сервере; оговорка: owner email жёстко зашит в коде (публичный email, не секрет) |
| Безопасность сессий | **PASS (частично)** | 32-байтный токен, в БД sha256, `HttpOnly`, `SameSite=Lax/None`, `Secure` для HTTPS/cross-site, 30 дней; **не** отзываются другие сессии при смене пароля через профиль; истёкшие сессии не чистятся; `SameSite=None` зависит от third-party cookies |
| Хеширование паролей | **PASS** | scrypt, соль 16 байт, хеш 64 байта, `timingSafeEqual`; в БД только `scrypt$…` |
| Восстановление пароля | **PASS (код)** | Одноразовый код, TTL 10 мин, scrypt-хеш кода, лимит 5 попыток, инвалидирование старых кодов/токенов, отзыв сессий, generic-ответы, владелец заблокирован; реальный Gmail не проверен |
| Защита SMTP | **PASS (код)** | Пароль только из env; ошибки маскируют пароль; `from` = `GMAIL_USER`; утечки в лог исключены; реальные credentials отсутствуют |
| CORS | **PASS по allowlist / FAIL по Origin на изменениях** | Чужой Origin не получает `ACAO`; но state-changing запросы не проверяют `Origin` и `Content-Type`; при cross-site cookie `SameSite=None` возможна CSRF (см. F-03) |
| Rate limiting | **PASS частично** | Есть лимиты на register/login/2fa/reset-verify/proof (в памяти) и persistent throttle на reset-request; нет persistent лимита на login, очистки `Map`, доверенной настройки прокси; `X-Forwarded-For` можно подделать при прямом доступе |
| CSRF | **FAIL (условно)** | Нет CSRF-токена/проверки Origin для POST/PUT/PATCH/DELETE. При текущем same-origin входе на Railway cookie `Lax` снижает риск; при входе через разрешённый cross-origin frontend (`SameSite=None`) риск реален |
| XSS | **PASS в основном** | `esc()` для HTML-вставок, `toast` через `textContent`, шаблон письма подставляет только 6-значный код; серверные данные в основном экранируются; CSP отсутствует |
| SQL injection | **PASS** | Prepared statements; динамические `WHERE`/`SET` собираются из фиксированных строк/allowlist; идентификаторы уроков/слов приводятся к числу; импорт использует allowlist колонок |
| Защита базы данных | **PASS частично** | `storage/` в `.gitignore`, каталог 700; но `initial-admin.txt` с устаревшим паролем, файлы БД/бэкапов 644, WAL/SHM, нет шифрования БД, нет автоматических бэкапов |
| Секреты в GitHub | **PASS** | .env/storage/db/initial-admin никогда не отслеживались; `.env.local` игнорируется; в истории совпадения только с именами переменных/примерами `github_pat_...` в старых docs; реальных значений нет |
| Доступ к админ-маршрутам | **PASS** | Все `/api/admin/*` под `admin=true`; 401/403 проверены; экспорт CSV и скриншоты тоже под проверкой |
| HTTP-заголовки | **PASS частично** | `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`; нет `Content-Security-Policy`, `Strict-Transport-Security` |
| Пароль в CLI | **Риск** | `owner:recover --password "..."` передаёт пароль аргументом (попадает в историю shell/список процессов); лучше интерактивный ввод/переменная |

### 8.2 Доказательства ключевых проверок

- На работающем сервере (реальная БД, только чтение):
  - `/api/health` → 200, `freeMode:true`, `email.configured:false`;
  - `/api/me`, `/api/curriculum`, `/api/vocabulary`, `/api/lessons/1`, `/api/admin/overview`, `/api/admin/students`, `/api/admin/settings`, `/api/admin/audit` → `401`;
  - `/storage/bao.db`, `/server.mjs`, `/DEPLOYMENT.md`, `/.env.local`, `/docs/index.html` → `404`;
  - `/api/%` → `400 BAD_REQUEST`; `POST /api/health` → `404`;
  - `Origin: https://evil.example` → нет `Access-Control-Allow-Origin`.
- На временной копии (отдельный порт, после удаления):
  - студент → `/api/admin/overview` = `403`;
  - владелец → все 11 read-only admin endpoints = `200`;
  - после `PUT /api/admin/settings/free-mode {"enabled":false}`:
    - `/api/curriculum`: HSK 1 free 1–30; HSK 2 free 1–5; HSK 3–6 free 1;
    - `GET /api/lessons/16` (HSK 1 №16) → 200; HSK 2 №1 → 200; HSK 3–6 №1 → 200; HSK 2 №6 → 402;
    - `/api/vocabulary?curriculum=3.0&page=1&limit=100` → `total:300`, `pages:3`, только `level:1`;
  - после `PUT /api/admin/lessons/1/access {"isPublished":false}` ученик всё равно получил `GET /api/lessons/1` → `200`;
  - `POST /api/admin/grants` с `Origin: https://evil.example`, `Content-Type: text/plain` и cookie владельца обработан как обычный запрос (вернул `400 INVALID_EMAIL` из-за пустого body-теста, **не 403**) — сервер не отклоняет чужой Origin на изменяющем запросе;
  - `POST /api/auth/password-reset/request` для `qnabibullo@gmail.com` → generic-ответ `{ok:true,...}`, код не создаётся;
  - cookie при `Origin` из `CORS_ORIGINS` выставляется как `SameSite=None; Secure`.

---

## 9. Premium System Analysis

| Требование | Фактическое состояние | Вывод |
|---|---|---|
| Первые 15 уроков HSK 1 бесплатны | В `docs/` — да: 15 бесплатных страниц; в API/БД — нет: бесплатны все 30 HSK 1 | **Расхождение** F-01 |
| Остальные уроки HSK 1 закрыты | В `docs/` — paywall; в API — HSK 1 №16–30 имеют `is_premium=0` и открываются при `freeMode=false` | **Не выполнено** F-01 |
| HSK 2–6 защищены | В `docs/` — все 525 страниц paywall; в API — HSK 2 №1–5 и первые уроки HSK 3–6 бесплатны, плюс сейчас `freeMode=true` открывает всё | **Не выполнено** F-01 |
| Ручная выдача Premium по email | `POST /api/admin/grants` + форма; `adminGrantPremiumByEmail`; только для существующего ученика, не для владельца; срок 1–3650 дней или дата; хранится в `manual_grants` отдельно от оплат | Реализовано; реальных грантов в БД нет, мутации в этом аудите не выполнялись |
| Срок подписки | `expires_at`; при выдаче/продлении/изменении даты; `active`/`paused`/`expired`/`revoked`; проверка срока ленивая + планировщик | Реализовано |
| Приостановка | `action:'pause'`: активный → `paused`, фиксируется `paused_at`; доступ Premium сразу прекращается (`getActiveGrantRow` проверяет `status==='active'`) | Реализовано |
| Возобновление | `action:'resume'`: `paused` → `active`, срок продлевается на длительность паузы | Реализовано |
| Отзыв доступа | `action:'revoke'` и `adminDeactivatePremium`; `return-to-free` отзывает гранты и отменяет платные подписки (Paddle — через API, Alif — локально) | Реализовано |
| Проверка Premium на сервере | `getEffectiveAccess`: owner → всегда premium; `freeMode` → всегда premium; иначе `paid status in active/trialing/past_due` или активный `manual_grant` | Серверная проверка есть, но перекрывается `freeMode` и неверными флагами |

Дополнительно: при `freeMode=true` `ME.premium` равен `true` для любого пользователя (источник `free_mode`), поэтому фронтенд и API считают всех Premium. Это влияет на статистику (`adminStudents` считает `premium` только по оплатам/грантам, а `hasPremiumAccess` — по free mode; возможна разница между UI ученика и админской аналитикой).

---

## 10. Email System Analysis

### Реализация

- `server/mailer.mjs`: Nodemailer, production transport `service: 'gmail'`; `auth.user = GMAIL_USER`, `auth.pass = GMAIL_APP_PASSWORD` (пробелы удаляются); таймауты 15/15/20 с; кэш транспорта.
- Отправитель: `Bao Chinese <GMAIL_USER>`; тема: `Bao Chinese — Password Reset Verification Code`; текст и HTML содержат код, срок 10 минут, фразу «If you did not request...», подпись `Bao Chinese Team`.
- Опциональные `GMAIL_SMTP_HOST`, `GMAIL_SMTP_PORT`, `GMAIL_SMTP_SECURE` — только для тестового локального SMTP; в production не нужны.
- Генерация кода: `crypto.randomInt(0, 1000000)` → 6 цифр с ведущими нулями; код не пишется в лог; в БД только scrypt-хеш.
- Срок кода: 10 минут (`RESET_CODE_TTL_MS`), срок resetToken: 10 минут (`RESET_TOKEN_TTL_MS`).
- Повторная отправка: новый запрос в пределах 60 с → `429 RATE_LIMITED` с `retryAfter`; новый код отменяет старые; кнопка `Resend Code` в UI блокируется на 60 секунд.
- Ограничения: persistent throttle на email/IP (`password_reset_requests`), 5 попыток ввода кода, IP-лимит 40/15 мин на verify (в памяти), лимит 5 запросов/15 мин на email, 20/15 мин на IP.
- Смена пароля: только `password_hash`; удаляются все сессии, login challenges, reset-коды и токены; `role`, `status`, Premium не меняются.
- Владелец: `isPasswordResetEligible` возвращает false для `qnabibullo@gmail.com`; запрос логируется как `auth.password_reset_owner_blocked`, письмо не отправляется.

### Что проверено, а что подготовлено

| Пункт | Статус в этом аудите |
|---|---|
| `npm run smtp:test` | Завершился с кодом 2: `SMTP is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD on the server.` |
| `/api/health.email.configured` | `false` |
| Реальное письмо Gmail | **Не отправлялось и не получено** |
| Локальный SMTP-приёмник | В этом аудите не запускался. По журналу предыдущей сессии был API-тест 54/54 с локальным SMTP-приёмником; это исторические данные, повторно не воспроизводились |
| Generic-ответ для владельца | Проверено на временной копии: ответ одинаковый, код не создаётся |
| Логика кода/хеша/TTL/лимитов | Проверена чтением кода; полный E2E сброса в этом аудите не выполнялся |

**Ограничение:** пока Gmail-переменные не заданы, восстановление пароля в production фактически не сможет доставить письмо. Пользователь всё равно получит общий ответ «код отправлен», а ошибка попадёт только в серверный лог/audit (`auth.password_reset_mail_failed`). Нужно задать `GMAIL_USER` и `GMAIL_APP_PASSWORD` (Google App Password, не обычный пароль) и проверить `npm run smtp:test -- --send`.

---

## 11. Static Website Analysis (`docs/`)

### Состав

- 568 файлов, 4 662 467 байт без сжатия; суммарно gzip — 1 655 274 байта.
- HTML: 549 (540 уроков + 6 уровней + `index.html` + `premium.html` + `premium-success.html`).
- CSS: 1 (`assets/site.css`, 24 947 байт); JS: 2 (`assets/site.js`, `assets/site-config.js`); шрифты: 6 woff2; маскоты: 7 webp; favicon.svg; manifest; robots.txt.
- Уроки: `docs/lessons/hsk{1..6}-NN.html`; бесплатные — только `hsk1-01`…`hsk1-15` (15 файлов с `lesson-data`, словами, `word-card`, `data-speak`, тренажёром); остальные 525 — только paywall `premium-gate` с текстом и ссылкой на защищённый backend.

### Проверка утечек

- Все 525 Premium-страниц проверены на маркеры `lesson-data`, `word-card`, `data-speak`, `trainer` → 0 совпадений; `premium-gate` присутствует.
- 15 бесплатных страниц содержат полный контент — корректно.
- На страницах уровней HSK 2–6 нет образцов иероглифов (`<b lang="zh-Hans">`) — только заглушки Premium.
- В первых 60 Premium-уроках проверено наличие первых 3 слов урока в их HTML → 0 совпадений.
- `docs/assets/site.js`: нет `BaoPremium`, нет хранения Premium-прав в `localStorage`; статус Premium запрашивается через `/api/me` с `credentials:'include'`; прогресс бесплатных уроков хранится в `bao_static_progress_v1`.
- `docs/assets/site-config.js`: `apiBase:""`, соцсети, контакты, цена `$6.50`, `freeMaxLesson:15`; Premium-слов нет.
- Локальные ссылки/ресурсы: 17 531 проверка, битых 0.

### Проблемы

- `apiBase` пустой, пока не задан `BAO_PUBLIC_URL` при сборке или через repository variable в workflow. Сейчас ссылки входа ведут на `premium.html#status`, а `Forgot Password?` в paywall — на `premium-success.html`, то есть реальный вход/восстановление с GitHub Pages не работают до настройки.
- Статический сайт не содержит SPA-личного кабинета; для входа пользователь переходит на Railway-приложение. Это соответствует выбранной архитектуре, но надо явно указать пользователю.
- На GitHub Pages проект будет доступен по подпути (`https://<user>.github.io/<repo>/`), а manifest использует относительные `./` — это корректно; но `robots.txt` с `Allow: /` не учитывает подпуть (не критично).
- Нет service worker; офлайн-режим не поддерживается.

---

## 12. GitHub Analysis

- Репозиторий: `Nabibullo/bao-chinese-app` (private).
- Локальная ветка `main`, HEAD `09b27d4d746ae3be1f3323cee9dde87de68b046e`; `origin/main` совпадает с HEAD; рабочее дерево чистое на момент проверки (до создания этого отчёта).
- Коммиты на `main`:
  - `09b27d4` — `Add GitHub Pages deployment workflow` (добавлен через GitHub integration, т.к. встроенный PAT не имел scope `workflow`);
  - `a47cf75` — `Add email password recovery, Gmail SMTP, and secure static build`;
  - `699edb5` — `Handle malformed URL and cookie encoding; pin Node 24 (#1)` (из remote);
  - более ранние: `1eb5dbe`, `c4a647e`, `3de2052`, `ac30c66`, `8728b80`.
- Удалённая ветка: `refs/heads/fix-bad-encoding-and-node-version` (`d8b402c5c7191778140835125c96979886bde03d`) существует на GitHub, но не втянута в локальный `main` и не отслеживается локально. Нужно проверить, не нужны ли её изменения (вероятно, старая ветка исправления URL/Node).
- GitHub Actions:
  - workflow `.github/workflows/pages.yml` запущен на push `09b27d4`;
  - job `deploy` завершился `failure` 2026-12-25T08:39:53Z, 3 аннотации;
  - причина из лога: `Get Pages site failed. Please verify that the repository has Pages enabled and configured to build using GitHub Actions... Error: Not Found`;
  - также есть предупреждение о Node.js 20 в `actions/checkout@v4` и `actions/configure-pages@v5` (пока не ошибка).
- `deploy/github-pages.yml` и `.github/workflows/pages.yml` идентичны; дублирование создаёт риск расхождения при правках.
- `.gitignore`: `storage/`, `*.db`, `*.db-shm`, `*.db-wal`, `.env`, `.env.*`, `node_modules/`, системные файлы. `storage/bao.db`, `.app_key`, `.env.local` проверены `git check-ignore` — игнорируются.
- Секреты:
  - отслеживаемые файлы не содержат реальных токенов/ключей; совпадения в `PRODUCTION_AUDIT.md`, `keys-check.md`, `bao.js` — только имена/примеры (`github_pat_...`, `pdl_live_***`), не значения;
  - в истории Git файлы `.env`, `storage/`, `*.db`, `initial-admin.txt` не появлялись;
  - `.env.local` содержит только одну переменную GitHub-токена, приложение её не читает; значения не выводились;
  - локальный `git remote` содержит встроенный токен в URL (значение не выводилось); не публиковать `git remote -v`/логи с URL, лучше перейти на credential helper/SSH;
  - `keys-check.md` и `analysis-deployment.md` устарели: упоминают старый URL/репозиторий и старые блокеры; это может путать.
- `screenshots/` (29 PNG, 5 МБ) и старые `app.js`, `styles.css`, `data.js`, `data/` остаются в репозитории. Перед публикацией репозитория стоит проверить скриншоты на старые тестовые данные и удалить мёртвые файлы.

---

## 13. Hosting and Deployment Analysis

### 13.1 Railway (backend)

- `railway.json`: builder `NIXPACKS`, start `node server.mjs`, healthcheck `/api/health`, restart on failure (max 5).
- `.nvmrc`: `24`; `package.json` → `engines.node: "24.x"` (ключ `engines` продублирован в JSON); lockfile v3; production-зависимости: `exceljs@4.4.0`, `nodemailer@7.0.13`.
- Сервер слушает `0.0.0.0:$PORT`; планировщик запускается каждые `BAO_SCHEDULER_MINUTES` (по умолчанию 15).
- **Environment Variables (значения не выводились):**

| Переменная | Нужна | Назначение / текущее состояние |
|---|---|---|
| `GMAIL_USER` | Да | Официальный Gmail Bao Chinese; сейчас не задана, `email.configured=false` |
| `GMAIL_APP_PASSWORD` | Да | Google App Password; сейчас не задана |
| `BAO_PUBLIC_URL` | Да | Публичный HTTPS-URL backend для Paddle return URL и сборки `docs/`; сейчас не задана в окружении |
| `BAO_STORAGE_DIR` | Да для Railway | `/data` — каталог volume для `bao.db` и `.app_key`; если не задать, используется локальный `storage/` |
| `BAO_ENCRYPTION_KEY` | Рекомендуется | 64 hex-символа; если не задана, ключ создаётся в `storage/.app_key`; при потере volume зашифрованные настройки провайдеров и 2FA станут нечитаемыми и `getSetting` вернёт defaults |
| `CORS_ORIGINS` | Да для Pages/Netlify | Список origin через запятую; нужен для кросс-доменных запросов и `SameSite=None`; сейчас не задан |
| `BAO_SCHEDULER_MINUTES` | Нет | Интервал планировщика, по умолчанию 15 |
| `PORT` | Нет | Задаёт Railway |
| `BAO_ADMIN_PASSWORD` | Нет | Только для первого запуска пустой БД; иначе генерируется случайный пароль и `storage/initial-admin.txt` |
| `BAO_DB_PATH` | Нет | Альтернативный путь к БД (используется скриптами/тестами) |
| `GMAIL_SMTP_HOST/PORT/SECURE` | Нет | Только для локального тестового SMTP, не для production |
| `BAO_PADDLE_API_BASE` | Нет | Только для тестового mock; в production не задавать |

- **SQLite + Railway volume:** текущая архитектура подходит для **одного** инстанса с persistent volume, смонтированным в `/data`. WAL и файловая БД не предназначены для нескольких реплик/горизонтального масштабирования. PostgreSQL потребовал бы переписать слой доступа (`node:sqlite` синхронный API, `db.prepare`, SQLite-специфичные `ON CONFLICT`, WAL, `AUTOINCREMENT`), поэтому сейчас это не «настройка», а отдельная миграция. Рекомендация: оставить SQLite на volume для текущего этапа, делать регулярные бэкапы БД и не масштабировать backend горизонтально без перехода на PostgreSQL.
- Перенос данных: скопировать `storage/bao.db` (и `.app_key`, если не задан `BAO_ENCRYPTION_KEY`) в `/data`; **не копировать** `initial-admin.txt`, `backups/` со старыми паролями и лишние WAL/SHM без остановки сервера. Схема при старте добавит таблицы сброса пароля, не удаляя данные.
- **Не развёрнуто:** публичного Railway-домена нет; деплой не выполнялся.

### 13.2 Frontend: GitHub Pages / Netlify

- GitHub Pages: workflow берёт `docs/` и подставляет `vars.BAO_PUBLIC_URL` в `docs/assets/site-config.js` (строковая замена `"apiBase":""`). Нужно:
  1. Settings → Pages → Source: **GitHub Actions** (сейчас Pages site не найден — отсюда падение workflow);
  2. Settings → Secrets and variables → Actions → Variables → `BAO_PUBLIC_URL=https://<railway-домен>`;
  3. перезапустить workflow.
- Netlify: publish directory `docs`, build command не нужен; но `docs/assets/site-config.js` должен содержать актуальный `apiBase` (пересобрать `docs/` с `BAO_PUBLIC_URL` или прописать значение до публикации). Конфигурационного файла Netlify в проекте нет.
- Для GitHub Pages subpath относительные ссылки в `docs/` корректны; `manifest.webmanifest` использует `./`; проверить после реальной публикации.
- Текущий `docs/assets/apiBase` пустой; workflow не прошёл; следовательно, **статический сайт сейчас не опубликован и не связан с backend**.

### 13.3 Email / HTTPS

- Gmail SMTP: см. раздел 10; без credentials не работает.
- HTTPS: за Railway-прокси cookie получает `Secure` при `x-forwarded-proto: https`; `BAO_PUBLIC_URL` должен быть `https://...`; Paddle return URL тогда тоже HTTPS. Проверка реального HTTPS не выполнялась.
- `CORS_ORIGINS` должен содержать origin GitHub Pages/Netlify **без слэша в конце**, иначе браузер не получит CORS-заголовки и cross-site cookie.

---

## 14. Performance and Compatibility

### 14.1 Статическая сборка

- Всего `docs/`: 568 файлов, 4,66 МБ; gzip суммарно 1,66 МБ.
- Крупнейшие файлы: `docs/hsk-6.html` — 96,7 КБ; `hsk-5.html` — 86,6 КБ; `hsk-4.html` — 56,4 КБ; шрифты `unbounded-latin.woff2` 40,3 КБ, `manrope-latin.woff2` 25,3 КБ, `unbounded-cyrillic.woff2` 25,2 КБ; CSS 24,9 КБ.
- Типичная бесплатная страница урока: ~22 КБ HTML, gzip ~5,5 КБ; `site.js` gzip ~7,5 КБ; `site.css` gzip ~5,4 КБ.
- Основное приложение: `bao.js` 298 КБ (gzip ~69,7 КБ), `bao.css` 63 КБ (gzip ~12,5 КБ), `index.html` 1 КБ; шрифты preload (2 woff2); 7 маскотов preload в JS.
- Изображения-маскоты в `docs`: 7 webp, 87 КБ суммарно; шрифты 113 КБ; кэш браузера для `assets` — `public, max-age=86400`, HTML/JS/CSS — `no-cache`.

### 14.2 Скорость и мобильность

- Сервер синхронный (`node:sqlite`), один процесс; для 5400 слов и 540 уроков запросы простые, индексы есть. Нагрузочное тестирование не проводилось.
- Главная страница приложения делает несколько последовательных/параллельных запросов (`/api/curriculum`, `/api/me`, статистика уже в `/api/me`); при 540 уроках `getCurriculumOverview` выполняет до 4 запросов на уровень + запрос на каждый урок (firstWords/wordCount) — это потенциально ~540×2 запросов к SQLite на один вызов; для текущего размера работает, но при росте нагрузки это узкое место.
- Мобильная вёрстка: media queries; на 390 px экран входа без переполнения; для остальных экранов в этом аудите не проверялось. Фиксированных широких таблиц в админке — есть `table-wrap` с горизонтальной прокруткой.
- JS: синтаксис проверен `node --check` для всех основных JS/MJS-файлов (0 ошибок). В браузере на экране входа ошибок не было.

### 14.3 Совместимость

- Требуются современные браузеры: ES modules, `fetch`, `Intl`, `speechSynthesis`, optional chaining, `Array.prototype.flatMap`, CSS grid. Chrome/Edge текущих версий подходят; старые Safari/IE — нет.
- `speechSynthesis` зависит от голосов ОС; на Linux/части Android китайский голос может отсутствовать. Своих аудиофайлов нет.
- Кросс-доменный вход с `SameSite=None; Secure` чувствителен к блокировке сторонних cookie (Safari ITP, Firefox ETP, Chrome third-party cookie policies). Если пользователь входит на Railway same-origin, проблема не возникает; если предполагается вход через отдельный frontend с API на Railway, это надо тестировать в реальных браузерах.
- При потере интернета: SPA показывает `NETWORK`/ошибку, повторов нет; статические страницы работают только из кэша браузера; service worker отсутствует.
- Внешние ссылки Instagram/Telegram/WhatsApp открываются в новой вкладке; WhatsApp в конфиге пустой, поэтому кнопка WhatsApp не выводится (в `docs` есть только Telegram).

---

## 15. Найденные ошибки

### Критические и высокие

| ID | Приоритет | Ошибка | Доказательство | Влияние | Что нужно сделать |
|---|---|---|---|---|---|
| F-01 | **High** | Бесплатные уроки в БД/API не соответствуют правилу «HSK 1 №1–15 бесплатно, остальные HSK 1 и HSK 2–6 закрыты»; сейчас `freeMode=true` открывает всё | БД: HSK 1 free 1–30, HSK 2 free 1–5, HSK 3–6 free 1; temp-тест при `freeMode=false`: уроки 16, HSK 2 №1, HSK 3–6 №1 отдают 200; `/api/health` → `freeMode:true` | Premium-доступ и монетизация не соответствуют требованиям; контент открыт всем вошедшим | Исправить `ensureLessons`/флаги `is_premium` под правило 15; проверять правило на сервере; в production явно решить судьбу `free_mode` (по умолчанию выключить или документировать как временный режим); пересобрать `docs/` |
| F-02 | **High** | Снятый с публикации урок доступен ученику по прямому ID | Temp-тест: `isPublished=false` → `GET /api/lessons/1` → 200; в `server.mjs`/`store.mjs` проверка `is_published` отсутствует в lesson/complete | Скрытые/черновые уроки доступны; админ не может реально скрыть урок от API | Проверять `is_published` в `GET /api/lessons/:id`, `POST /api/lessons/:id/complete`, `buildLessonExercises`; возвращать 404/403 для неопубликованных |
| F-03 | **Medium** | Нет проверки Origin/CSRF для изменяющих запросов; при cross-site входе cookie `SameSite=None` | Temp-тест: owner cookie + `Origin: https://evil.example` + `Content-Type: text/plain` → запрос обработан (400 валидации, не 403); при разрешённом Origin cookie `SameSite=None; Secure` | При использовании отдельного frontend с API-входом возможны CSRF-действия от чужого сайта (создание грантов, блокировка, изменение настроек); при same-origin входе риск ниже из-за `Lax` | Проверять `Origin`/`Referer` на POST/PUT/PATCH/DELETE, требовать `application/json`, добавить CSRF-токен или перейти на `SameSite=Lax`, если cross-site вход не нужен |
| F-04 | **Medium** | Утечка части Premium-контента через API: `firstWords` закрытых уроков и все 300 слов HSK 1 для бесплатного пользователя | `getCurriculumOverview` отдаёт `firstWords` без проверки `isPremium`; temp-тест `/api/vocabulary` при `freeMode=false` → `total:300`, 3 страницы, только level 1 | Бесплатный пользователь видит первые 3 слова закрытых уроков и слова уроков HSK 1 №16–30; расхождение с политикой `docs/`, где эти слова скрыты | Скрывать `firstWords` для `locked` уроков или явно разрешить как preview; ограничить `/api/vocabulary` словами бесплатных уроков при `freeMode=false` |
| F-05 | **High (deploy)** | GitHub Pages workflow падает; `docs/` не связан с backend | Actions run `51756789318` → `Get Pages site failed. Not Found`; `docs/assets/site-config.js` → `apiBase:""` | Статический сайт не опубликован; вход/восстановление/Premium с него не работают | Включить Pages Source: GitHub Actions; задать repository variable `BAO_PUBLIC_URL`; перезапустить workflow; при Netlify — пересобрать `docs/` с URL |
| F-06 | **High (email)** | Gmail SMTP не настроен; реальная доставка не проверена | `npm run smtp:test` → exit 2; `/api/health` → `email.configured:false`; `.env.local` не содержит Gmail-переменных | Восстановление пароля не сможет доставить код в production; ошибка SMTP пользователю не показывается | Задать `GMAIL_USER`, `GMAIL_APP_PASSWORD` в Railway (и локально для теста), выполнить `npm run smtp:test -- --send`, проверить реальный E2E-сброс |

### Средние и низкие

| ID | Приоритет | Ошибка / риск | Доказательство | Рекомендация |
|---|---|---|---|---|
| F-07 | Medium | `storage/initial-admin.txt` содержит устаревший начальный пароль владельца; файлы БД/бэкапов доступны для чтения владельцу файла (644), хотя каталог 700 | Файл 443 байта, режим 600; проверка без вывода пароля: хеш не совпадает с текущим; `storage/` в `.gitignore` | Удалить `initial-admin.txt` и старые `backups/` перед переносом volume; выставить 600 на БД/бэкапы; не копировать старые секреты |
| F-08 | Medium | Rate limiting только в памяти для login/register/2FA/verify/proof; `X-Forwarded-For` берётся без доверенной настройки; buckets не чистятся | `server.mjs: rateLimit`, `clientIp`; при рестарте лимиты сбрасываются | Сделать persistent-лимиты для входа/верификации, очищать buckets, настроить доверенный proxy/`trust proxy`, не доверять XFF от клиента напрямую |
| F-09 | Medium | Нет ограничения максимальной длины пароля при регистрации и `PATCH /api/me`; только reset-confirm ограничен 200; `scryptSync` выполняется в основном потоке | `server.mjs` register; `store.updateUser`; подтверждено чтением | Ввести max length (например 200) во всех местах; рассмотреть асинхронный scrypt/лимит размера запроса |
| F-10 | Medium | Смена пароля через профиль не отзывает другие сессии; истёкшие сессии не удаляются | `updateUser` не удаляет `sessions`; `createSession` 30 дней; в БД 7 сессий, очистки нет | Удалять все сессии при смене пароля (кроме, возможно, текущей) и периодически чистить истёкшие |
| F-11 | Low | CSV-экспорт уязвим к formula injection | `server/tabular.mjs: toCSV` экранирует кавычки/разделители, но не `=`, `+`, `-`, `@` в начале поля | Нейтрализовать формулы (префикс `'`) для пользовательских полей |
| F-12 | Low | Нет CSP/HSTS; preflight `Access-Control-Allow-Headers` не включает `Authorization`, хотя сервер поддерживает Bearer; `/api/health` публично показывает статус провайдеров/почты | `server.mjs` заголовки и OPTIONS; `route('/api/health')` | Добавить CSP/HSTS; расширить allow-headers при необходимости Bearer; оценить, нужен ли публичный `providers` в health |
| F-13 | Low | `package.json` содержит два ключа `"engines"`; JSON парсится с последним значением | Проверка: 2 вхождения `"engines"`, Node `24.x` | Удалить дубликат |
| F-14 | Low | Дублирование workflow `deploy/github-pages.yml` и `.github/workflows/pages.yml`; Node 20 warning в actions; `configure-pages` с `enablement:false` | Сравнение файлов идентично; лог job содержит `Node.js 20 is deprecated` | Оставить один источник истины; обновить версии actions при необходимости; включить Pages в настройках |
| F-15 | Low | Мёртвые/устаревшие файлы: `app.js`, `styles.css`, `data.js`, `data/`, `screenshots/` (5 МБ), `seed/` (6,5 МБ); старые отчёты противоречат текущему состоянию | `index.html` подключает только `bao.js`/`bao.css`; старые docs упоминают другой repo/URL | Убрать неиспользуемое после проверки; обновить/удалить старые отчёты; проверить скриншоты на тестовые данные |
| F-16 | Low | CSS/JS-код: дублирующиеся ключи в `errMsg` (`INVALID_EMAIL`, `BAD_CURRENT_PASSWORD`); смешение `tg/ru` с английскими подписями шагов | `bao.js` строки 171–209, 290–337 | Почистить карту ошибок; решить, нужна ли полная локализация на 4 языка |
| F-17 | Info | 0 из 5400 аудиофайлов; все 5400 переводов имеют `verified=0` (машинные) | SQL-запрос к `vocabulary` | Если требуется собственное аудио/проверенные переводы — планировать контентную работу; сейчас озвучка только TTS браузера |
| F-18 | Info | `d8b402c` remote-ветка `fix-bad-encoding-and-node-version` не входит в `main`; локально не отслеживается | `git ls-remote --heads origin` | Проверить и при необходимости влить/удалить ветку; не оставлять неопределённость |
| F-19 | Info | `README.md` содержит только заголовок; нет локального гайда запуска | `README.md` | Добавить краткий quick start (после аудита, при необходимости) |

---

## 16. Приоритетный план исправлений (рекомендация; в этом аудите не выполнялся)

1. **F-01 / F-02 / F-04:** привести `is_premium` и проверки API к требованию; закрыть прямой доступ к неопубликованным и Premium-урокам; убрать утечку `firstWords`/HSK 1 слов; решить вопрос `freeMode`.
2. **F-06:** настроить Gmail App Password, проверить `smtp:test --send` и реальный сброс пароля на тестовом аккаунте.
3. **F-05 / F-03:** включить GitHub Pages с источником GitHub Actions, задать `BAO_PUBLIC_URL`, перезапустить workflow; закрыть CSRF/Origin-проверками.
4. **F-07 / F-08 / F-09 / F-10:** удалить `initial-admin.txt`, настроить права/бэкапы, persistent rate limits, максимальную длину пароля, отзыв сессий.
5. **F-11–F-18:** закрыть низкоприоритетные замечания и провести реальный E2E-прогон на staging (ученик, владелец, 2FA, Premium-гранты, Paddle sandbox).

---

## Приложение A. Проверенные команды и наблюдения

| Проверка | Результат |
|---|---|
| `node --check` для `server.mjs`, `server/*.mjs`, `scripts/*.mjs`, `bao.js`, `scripts/static-site/site.js` | 0 синтаксических ошибок |
| `npm ls --omit=dev --depth=0` | `exceljs@4.4.0`, `nodemailer@7.0.13` |
| `PRAGMA integrity_check` | `ok` |
| `PRAGMA foreign_key_check` | `[]` |
| SQL-агрегаты | 3 users, 540 lessons, 5400 vocabulary, 5400 lesson_words, 1 lesson_progress, 7 sessions, 28 audit_logs, 0 subscriptions/payments/grants/reset |
| `du -sh docs` | 4,6M; 568 files; 549 HTML |
| сканирование `docs` | 15 free / 525 premium; 0 проблем; 0 битых ссылок из 17531 |
| `npm run smtp:test` | exit 2, SMTP не настроен |
| безопасные HTTP-запросы | 401/403/404/400 соответствуют ожиданиям; `/api/health` 200 |
| временный API-тест | owner read-only admin 200; student admin 403; free-флаги и unpublished-доступ подтверждены |
| браузер | login/register/forgot-step-1/mobile 390px проверены; ошибок на экране входа нет |

**Итог:** проект функционально развит и содержит рабочую базу для восстановления пароля, Premium-грантов и админки, но **не готов к платной публикации в текущем состоянии** из-за расхождения правила бесплатного доступа (F-01), доступа к неопубликованным урокам (F-02), неготовности Gmail (F-06) и незавершённой публикации GitHub Pages (F-05). Все ограничения и непроверенные области перечислены в разделе 0.
