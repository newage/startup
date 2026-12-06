# Startup FAQ chat

FAQ-чат фонду Twój StartUp: Hono у Cloudflare Workers віддає сторінку чату (`public/`) і `POST /api/chat`, який шукає найближче питання в Pinecone і формує відповідь через Claude.

## Підготовка

```bash
npm install
cp .env.example .env   # заповни ANTHROPIC_API_KEY і PINECONE_API_KEY
```

## Завантаження FAQ у Pinecone (одноразово)

```bash
npm run ingest
```

Скрипт читає `.agents/propose/faq.json`, створює індекс `startup-faq` (вбудована модель `multilingual-e5-large`), якщо його ще немає, і записує 384 записи — по одному на кожен варіант питання. Повторний запуск перезаписує ті самі записи.

## Локальний запуск

```bash
npm run dev            # wrangler dev читає ключі з .env; сторінка на http://localhost:8787
npm test               # unit-тести
npm run typecheck
```

## Прод

```bash
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put PINECONE_API_KEY
npm run deploy
```

## API

`POST /api/chat` з тілом `{ "messages": [{ "role": "user" | "assistant", "content": "..." }] }` — до 3 останніх повідомлень чату, останнє від `user`.

| Статус | Тіло | Коли |
|---|---|---|
| 200 | `{ "answer": "..." }` | відповідь мовою питання, лише з FAQ |
| 400 | `{ "error": "..." }` | невалідна форма; `user` > 500 або `assistant` > 1500 символів; останнє не від `user` |
| 429 | `{ "error": "..." }` | понад 60 запитів за 60 с сумарно для всіх (`wrangler.toml` → `[[ratelimits]]`) |
| 502 | `{ "error": "..." }` | помилка Pinecone або Claude (деталі — лише в логах Worker) |
