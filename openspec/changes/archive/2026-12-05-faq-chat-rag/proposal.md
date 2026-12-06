# Proposal

## Why

Відвідувачі фонду Twój StartUp ставлять однакові питання російською, українською та польською, а відповіді існують лише польською у FAQ — без чату людина шукає по сайту або пише координатору. Потрібен тестовий FAQ-чат, який відповідає мовою питання і лише з FAQ, бо бот, що вигадує відповіді про ZUS чи документи, гірший за відсутність бота.

## What Changes

- Новий проєкт Cloudflare Worker на Hono: статична сторінка чату й API в одному Worker (`public/index.html`, `src/index.ts`, `wrangler.toml`).
- Одноразовий локальний скрипт `scripts/ingest.ts`: розбирає `.agents/propose/faq.json` (32 FAQ-записи × 12 варіантів питань) і записує 384 записи в Pinecone-індекс з вбудованою моделлю ембедингів; кожен запис несе повну відповідь (дублювання навмисне).
- `POST /api/chat`: приймає до 3 останніх повідомлень чату, шукає в Pinecone найближчий варіант питання до останнього повідомлення користувача (top-1, без порога) і передає знайдену відповідь разом з історією в Claude `claude-haiku-5-5`; повертає JSON `{ answer }`.
- Системний промпт Claude: відповідь ≤1000 символів, лише з наданої FAQ-інформації, мовою питання; якщо FAQ не відповідає на питання — фіксована фраза «немає такої інформації, зверніться до координатора фонду».
- Захист API: валідація входу (400) і спільний для всього Worker ліміт частоти 60 запитів/60 с через Cloudflare Rate Limiting binding (429).
- Сторінка чату: дизайн з `.agents/propose/chat.html` (бандл-експорт) розпаковується у звичайний `public/index.html` з JS, що викликає `/api/chat`.
- Поріг score 0.80 з початкової постановки **знято** рішенням розробника (тестовий варіант).

## Capabilities

### New Capabilities
- `faq-ingest`: завантаження FAQ з `faq.json` у векторний індекс Pinecone — формат запису, ідентифікатори, ідемпотентність, створення індексу.
- `faq-chat-api`: ендпойнт `/api/chat` — контракт запиту/відповіді, пошук top-1, побудова запиту до Claude, правила відповіді, валідація, ліміт частоти, обробка помилок.
- `chat-page`: веб-сторінка чату — надсилання історії, індикатор очікування, показ відповідей і помилок.

### Modified Capabilities
(немає)

## Impact

- Нові файли: `package.json`, `tsconfig.json`, `wrangler.toml`, `src/index.ts`, `scripts/ingest.ts`, `public/index.html`, `.gitignore`, `.env.example`.
- Залежності: `hono`, `@anthropic-ai/sdk`, `@pinecone-database/pinecone`, `wrangler` (dev), `tsx` або аналог для запуску скрипта (dev).
- Зовнішні системи: Pinecone (індекс з integrated embedding `multilingual-e5-large`), Anthropic API, Cloudflare Workers (static assets + Rate Limiting binding).
- Секрети: `ANTHROPIC_API_KEY`, `PINECONE_API_KEY` — прод через `wrangler secret put`, локально через `.env`.
- Джерело рішень: `openspec/changes/faq-chat-rag/decisions.md`.
