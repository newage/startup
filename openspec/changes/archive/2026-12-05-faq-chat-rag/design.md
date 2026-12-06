# Design

## Context

Репозиторій порожній (лише `.agents/` і `openspec/`), тож це greenfield-проєкт. Мотивацію див. у `proposal.md` (розділ Why), рішення воронки — у `decisions.md`. Обмеження, які задають підхід:

- Платформа фіксована: один Cloudflare Worker на Hono віддає і статику (`public/`), і API.
- `faq.json`: 32 FAQ-записи, відповіді польською (≤692 символи), по 12 варіантів питань (по 4 на RU/UK/PL).
- `chat.html` — бандл-експорт дизайну: `__bundler/template` містить ~24 KB HTML сторінки, `__bundler/manifest` — стиснені base64-ресурси (JS-рантайм, шрифт Inter з Google Fonts), `ext_resources` — React 18 з CDN.
- Модель і параметри Claude захардкоджені (`claude-haiku-5-5`, effort low, max_tokens 1024).

## Goals / Non-Goals

**Goals:**
- Мінімальний робочий тестовий RAG-чат: ingest → пошук top-1 → Claude → JSON.
- Сторінка у вигляді макета без бандл-рантайму й React.
- Передбачувані витрати: спільний ліміт частоти.

**Non-Goals:**
- Поріг релевантності, перепис запиту з урахуванням контексту, reranking.
- Стрімінг відповіді (SSE).
- Ліміти за IP/сесією, авторизація, капча.
- Збереження історії чатів на сервері, аналітика.
- Автоматичний ingest при деплої (запускається вручну локально).

## Decisions

### 1. Структура проєкту
```
startup_faq/
  public/index.html     ← сторінка чату (Workers static assets)
  src/index.ts          ← Hono: POST /api/chat
  scripts/ingest.ts     ← одноразово: faq.json → Pinecone
  wrangler.toml
  package.json, tsconfig.json, .gitignore, .env.example
```
`wrangler.toml`: `main = "src/index.ts"`, `[assets] directory = "./public"`, `compatibility_flags = ["nodejs_compat"]` (потрібен SDK), binding rate limiter. Запити не на `/api/*` обслуговують static assets.

### 2. Індекс Pinecone з integrated inference
- Константи в коді: `PINECONE_INDEX_NAME = "startup-faq"`, `PINECONE_TEXT_FIELD = "text"`.
- Ingest: `pc.createIndexForModel({ name, cloud: "aws", region: "us-east-1", embed: { model: "multilingual-e5-large", fieldMap: { text: "text" } }, waitUntilReady: true })`, якщо `describeIndex` каже, що індексу немає. Далі `index.namespace("__default__").upsertRecords(records)` пачками (≤96 записів на виклик — ліміт integrated upsert).
- Запис: `{ _id: "${parent_id}-q${i}", text: question, answer: faq.text, parent_id }`.
- Чат: `index.namespace(...).searchRecords({ query: { topK: 1, inputs: { text: lastUserMessage } }, fields: ["text", "answer", "parent_id"] })`.
- **Чому не зовнішні ембединги:** зайвий сервіс, ключ і запит на кожне повідомлення (див. `decisions.md`).
- **Чому без порога:** рішення розробника (тестовий варіант); захист від нерелевантного top-1 перенесено в системний промпт.

### 3. Запит до Claude
- `messages`: до 3 останніх повідомлень клієнта як є (user/assistant). Якщо після обрізання до 3 перше повідомлення має роль `assistant`, його відкидаємо, бо Messages API вимагає починати з `user`.
- `system`: правила + знайдений FAQ-блок:
  - відповідай лише на основі FAQ-фрагмента нижче, нічого не вигадуй;
  - мовою останнього повідомлення користувача;
  - не довше 1000 символів;
  - якщо фрагмент не відповідає на питання — лише фраза «немає такої інформації, зверніться до координатора фонду» (перекладена мовою питання);
  - FAQ-фрагмент: знайдене питання + `answer` у тегах `<faq>…</faq>`.
  - попередні відповіді спиралися на інші фрагменти, які зараз не показані, тож їх не коментувати і не виправляти (без цього правила модель «виправляла» власні попередні відповіді — виявлено в e2e).
- Після останнього питання — коротке системне повідомлення в `messages` (`role: "system"`) з нагадуванням про мову: правило лише в `system` губилось, коли історія іншою мовою (виявлено в e2e).
- Параметри: `model: "claude-haiku-5-5"`, `max_tokens: 1024`, `output_config: { effort: "low" }`. Розробник підтвердив, що модель підтримує effort; точну назву поля звірити з типами встановленої версії `@anthropic-ai/sdk`.
- Відповідь: конкатенація text-блоків. Обрізати до 1000 символів на сервері не будемо — довжину тримає промпт; max_tokens 1024 — запобіжник.
- **Чому FAQ у system, а не в user:** користувач не може «перекрити» фрагмент своїм текстом, а історія лишається чистою.

### 4. Hono-роут `/api/chat`
Порядок: rate limit → парсинг/валідація → пошук → Claude → `{ answer }`.
- Rate limit: `await env.CHAT_LIMITER.limit({ key: "global" })`; `!success` → 429 `{ error }`. Конфіг: `[[ratelimits]] name = "CHAT_LIMITER"`, `simple = { limit = 60, period = 60 }`.
- Валідація вручну (без zod — одна проста форма): масив, ролі, рядки, `user` ≤500 символів, `assistant` ≤1500 (відповіді бувають до 1000 і повертаються в історії), останнє від `user` → інакше 400.
- Помилки Pinecone/Claude: `try/catch` → `console.error(err)` → 502 `{ error: "Сервіс тимчасово недоступний" }`.
- Клієнти SDK створюються в обробнику з `c.env` (у Workers env недоступний на рівні модуля).

### 5. Секрети і локальна розробка
- Прод: `wrangler secret put ANTHROPIC_API_KEY`, `wrangler secret put PINECONE_API_KEY`.
- Локально: `.env` у корені — `wrangler dev` підхоплює його як змінні Worker (за відсутності `.dev.vars`); `scripts/ingest.ts` читає той самий `.env` (`process.loadEnvFile` або `dotenv`) і запускається через `npx tsx scripts/ingest.ts`.
- `.gitignore`: `.env`, `.dev.vars`, `node_modules`, `.wrangler`. Ключі описано в `.env.example` без значень.

### 6. Сторінка з бандлу
- Розпакувати `__bundler/template` (JSON-рядок з HTML) і, за потреби, стиснені ресурси manifest (gzip+base64), щоб взяти розмітку і CSS макета.
- Переписати у статичний `public/index.html`: власна розмітка + CSS з макета, шрифт Inter через `<link>` на Google Fonts, vanilla JS замість React/рантайму бандлера.
- JS: масив `history`; при надсиланні додає `{role:"user"}`, шле `history.slice(-3)`, показує індикатор, блокує поле; на 200 додає `{role:"assistant", content: answer}`; на помилку показує повідомлення (429 — «спробуйте пізніше») і не додає його в history.
- **Чому не лишати бандл як є:** у ньому немає точки виклику API, він тягне React з CDN, а 406 KB base64 не підтримуються руками.

## Risks / Trade-offs

- [Немає порога → нерелевантний top-1 потрапляє в Claude] → правило «поза FAQ» у system prompt; приймаємо, що Haiku інколи помилиться.
- [Уточнення без контексту («а для ZUS теж?») шукаються погано] → історія в Claude частково компенсує; обмеження тестового варіанту.
- [Спільний ліміт 60/хв: одна людина-зловмисник блокує всіх] → прийнятно для тесту; ліміт змінюється в `wrangler.toml`.
- [Rate Limiting binding рахує в межах локації Cloudflare, ліміт приблизний] → для захисту від рахунку цього достатньо.
- [Відповіді польською з YouTube-посиланнями: Claude може загубити посилання при перекладі] → у промпті попросити зберігати посилання як є.
- [Розпакування бандлу може не відтворити дизайн піксель-у-піксель] → критерій — візуальна відповідність макету, не ідентичність DOM.

## Migration Plan

1. `npm install`; заповнити `.env` (`ANTHROPIC_API_KEY`, `PINECONE_API_KEY`).
2. `npx tsx scripts/ingest.ts` — створює індекс і завантажує 384 записи.
3. Локальна перевірка: `npx wrangler dev`.
4. Прод: `wrangler secret put …` для обох ключів, `npx wrangler deploy`.
Відкат: `wrangler rollback`; індекс не впливає на інші системи і видаляється в консолі Pinecone.
