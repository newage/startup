# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

FAQ chat for the Twój StartUp foundation. A single Cloudflare Worker (Hono) serves the static chat page from `public/` and `POST /api/chat`, which finds the closest FAQ question in Pinecone and has Claude answer from that FAQ entry only. README, code comments, test names and OpenSpec artifacts are written in Ukrainian; keep that convention.

## Commands

```bash
npm run dev                          # wrangler dev, http://localhost:8787, reads keys from .env
npm test                             # vitest run (unit tests only, no network)
npx vitest run test/chat.test.ts     # one test file
npx vitest run -t "приймає одне питання"   # one test by name
npm run typecheck                    # tsc --noEmit over src, scripts, test
npm run ingest                       # one-off: .agents/propose/faq.json → Pinecone (needs PINECONE_API_KEY in .env)
npm run deploy                       # prod; secrets via `npx wrangler secret put ANTHROPIC_API_KEY` / `PINECONE_API_KEY`
```

## Architecture

Request flow (`src/index.ts`):
1. Rate limit via the `CHAT_LIMITER` binding with one shared key `"global"` (60 req / 60 s for the whole Worker, configured in `wrangler.toml`). Deliberately not per-IP: testers share one office IP.
2. `validateMessages` (`src/chat.ts`): ≤3 most recent messages, last must be `user`, trimmed so history starts with `user`; `user` ≤500 chars, `assistant` ≤1500 chars (past answers are echoed back by the browser). The Worker is stateless; the browser sends the history each time.
3. Pinecone `searchRecords` on the **last user message only**, `topK: 1`, **no score threshold** (the 0.80 threshold in `.agents/propose/setup.md` was dropped on purpose).
4. Claude call: the matched FAQ answer goes into the **system prompt** (`buildSystemPrompt`), not into user messages. A trailing `role: "system"` `LANGUAGE_REMINDER` message is appended after the history because the language rule in the system prompt gets lost when history/FAQ are in another language. Off-topic matches are handled by the prompt returning a fixed "no information" phrase (`NO_INFO_PHRASE`) translated into the user's language.
5. Any Pinecone/Claude failure → 502 with a generic message; details go only to Worker logs.

Indexing (`scripts/ingest.ts` + `src/faq.ts`): Pinecone index with integrated embedding (`multilingual-e5-large`, `fieldMap: { text: "text" }`), so there is no separate embeddings API. `buildRecords` creates one record per question variant (32 entries × 12 variants in RU/UK/PL = 384), each duplicating the full Polish answer; ids are `${parent_id}-q${i}`, so re-running ingest is idempotent. The FAQ source data lives in `.agents/propose/faq.json`.

`src/config.ts` holds intentionally hardcoded settings (index name, text field, namespace, embed model, `claude-haiku-5-5` / effort `low` / max_tokens 1024, history and length limits). These were fixed by the spec; don't move them to env vars. Only `ANTHROPIC_API_KEY` and `PINECONE_API_KEY` are secrets.

`public/index.html` is a static page unpacked from the design bundle `.agents/propose/chat.html`; `wrangler.toml` routes only `/api/*` through the Worker, everything else is static assets.

## Spec-driven workflow (OpenSpec)

Changes go through OpenSpec (`openspec/`, skills in `.claude/skills/openspec-*`, commands `/opsx:*`). Current specs: `openspec/specs/{faq-chat-api,chat-page,faq-ingest}/spec.md`. The rationale for the design decisions above (no threshold, shared rate-limit key, system-prompt placement, integrated embedding) is in `openspec/changes/archive/2026-12-05-faq-chat-rag/decisions.md`; the comment in `src/config.ts` still points to the pre-archive path.
