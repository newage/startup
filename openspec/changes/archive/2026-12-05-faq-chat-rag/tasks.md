# Tasks

## 1. Каркас проєкту

- [x] 1.1 Створити `package.json` (type: module; deps: `hono`, `@anthropic-ai/sdk`, `@pinecone-database/pinecone`; devDeps: `wrangler`, `typescript`, `tsx`, `vitest`, `@cloudflare/workers-types`; scripts: `dev`, `deploy`, `ingest`, `test`) і `tsconfig.json`; перевірка: `npm install` проходить без помилок
- [x] 1.2 Створити `wrangler.toml`: `main = "src/index.ts"`, `[assets] directory = "./public"`, `compatibility_flags = ["nodejs_compat"]`, `[[ratelimits]] name = "CHAT_LIMITER"` з `limit = 60, period = 60`; перевірка: `npx wrangler deploy --dry-run` проходить
- [x] 1.3 Створити `.gitignore` (`.env`, `.dev.vars`, `node_modules`, `.wrangler`) і `.env.example` з `ANTHROPIC_API_KEY=` та `PINECONE_API_KEY=` без значень; перевірка: `git status` не показує `.env`

## 2. Ingest FAQ у Pinecone (spec `faq-ingest`)

- [x] 2.1 Винести константи `PINECONE_INDEX_NAME = "startup-faq"` і `PINECONE_TEXT_FIELD = "text"` у спільний `src/config.ts` (використовують і Worker, і скрипт); перевірка: `npx tsc --noEmit`
- [x] 2.2 Реалізувати чисту функцію `buildRecords(faq)` → записи `{ _id: "${parent_id}-q${i}", text, answer, parent_id }`; перевірка: vitest на реальному `faq.json` — 384 записи, унікальні `_id`, однаковий `answer` у межах `parent_id`
- [x] 2.3 Реалізувати `scripts/ingest.ts`: читає `.env` (вихід з кодом 1 і повідомленням, якщо немає `PINECONE_API_KEY`), створює індекс через `createIndexForModel` (`multilingual-e5-large`, `fieldMap: { text: "text" }`, `waitUntilReady`), якщо його немає, і upsert-ить записи пачками ≤96; перевірка: `npm run ingest` двічі поспіль → у консолі Pinecone 384 записи
- [x] 2.4 Описати запуск ingest у `README.md` (заповнити `.env`, `npm run ingest`); перевірка: команда з README виконується як написано

## 3. API `/api/chat` (spec `faq-chat-api`)

- [x] 3.1 Реалізувати `validateMessages(body)` у `src/chat.ts`: масив, ролі `user|assistant`, `content` — рядок (`user` ≤500, `assistant` ≤1500 символів), останнє від `user`, обрізання до 3 останніх і відкидання першого `assistant` після обрізання; перевірка: vitest на сценаріях зі spec (501 символ, останній assistant, 5 повідомлень)
- [x] 3.2 Реалізувати `buildSystemPrompt(match)`: правила з design §3 (лише FAQ, мовою питання, ≤1000 символів, зберігати посилання, фраза «зверніться до координатора фонду» поза FAQ) + `<faq>` з питанням і `answer`; перевірка: vitest — промпт містить `answer` і всі правила
- [x] 3.3 Реалізувати `src/index.ts` (Hono): `POST /api/chat` → `CHAT_LIMITER.limit({ key: "global" })` (429) → валідація (400) → `searchRecords` top-1 за останнім повідомленням → `messages.create` з `claude-haiku-5-5`, `max_tokens: 1024`, effort low (назву поля звірити з типами SDK) → 200 `{ answer }`; помилки Pinecone/Claude → `console.error` + 502 `{ error }`; перевірка: `npx tsc --noEmit` і `npx wrangler dev` + `curl` з питанням українською повертає 200 і відповідь українською
- [x] 3.4 Перевірити поведінку зі spec вручну через `wrangler dev` + `curl`: питання російською знаходить `twojstartup-faq-01`; «Яка завтра погода у Варшаві?» повертає фразу про координатора; невалідний ключ Pinecone в `.env` → 502 без тексту помилки Pinecone
- [x] 3.5 Описати в `README.md` локальний запуск (`npm run dev`), прод-секрети (`wrangler secret put ANTHROPIC_API_KEY`, `PINECONE_API_KEY`) і деплой; перевірка: команди з README виконуються як написано

## 4. Сторінка чату (spec `chat-page`)

- [x] 4.1 Розпакувати `__bundler/template` (і за потреби ресурси manifest) з `.agents/propose/chat.html` у тимчасову теку scratchpad, щоб отримати розмітку і CSS макета; перевірка: розпакований HTML відкривається в браузері й виглядає як макет
- [x] 4.2 Зверстати `public/index.html`: розмітка і CSS макета, Inter через Google Fonts `<link>`, без React/`__bundler`; перевірка: `grep __bundler public/index.html` порожній, сторінка на `/` у `wrangler dev` візуально відповідає макету
- [x] 4.3 Додати vanilla JS: history, надсилання `history.slice(-3)` на `/api/chat`, індикатор очікування і блокування введення, показ `answer`, повідомлення про помилку (429 — «спробуйте пізніше») без додавання в history; перевірка: у `wrangler dev` розмова з двох питань — у DevTools другий запит містить 3 повідомлення; тимчасово знижений ліміт дає повідомлення про 429 і активне поле

## 5. Наскрізна перевірка

- [x] 5.1 У `wrangler dev` пройти розмову трьома мовами (RU, UK, PL) через сторінку: відповіді мовою питання, ≤1000 символів, з фактами лише з FAQ; `npm test` зелений
