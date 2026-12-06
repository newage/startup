import Anthropic from "@anthropic-ai/sdk";
import { Pinecone } from "@pinecone-database/pinecone";
import { Hono } from "hono";
import { buildSystemPrompt, validateMessages } from "./chat";
import {
  CLAUDE_EFFORT,
  CLAUDE_MAX_TOKENS,
  CLAUDE_MODEL,
  PINECONE_INDEX_NAME,
  PINECONE_NAMESPACE,
  PINECONE_TEXT_FIELD,
} from "./config";

type Env = {
  ANTHROPIC_API_KEY: string;
  PINECONE_API_KEY: string;
  CHAT_LIMITER: RateLimit;
};

const LANGUAGE_REMINDER =
  "Reply in the same language as the user's message directly above, not in the language of the FAQ or of earlier messages.";

const UNAVAILABLE ="Сервіс тимчасово недоступний. Спробуйте пізніше.";

const app = new Hono<{ Bindings: Env }>();

app.post("/api/chat", async (c) => {
  // Спільний ліміт на весь Worker: тестують з одного офісу через один IP.
  const { success } = await c.env.CHAT_LIMITER.limit({ key: "global" });
  if (!success) return c.json({ error: "Забагато запитів. Спробуйте за хвилину." }, 429);

  const body = await c.req.json().catch(() => null);
  const validated = validateMessages(body);
  if (!validated.ok) return c.json({ error: validated.error }, 400);
  const { messages } = validated;
  const lastQuestion = messages[messages.length - 1].content as string;

  try {
    const pc = new Pinecone({ apiKey: c.env.PINECONE_API_KEY });
    const index = pc.index({ name: PINECONE_INDEX_NAME, namespace: PINECONE_NAMESPACE });
    const search = await index.searchRecords({
      query: { topK: 1, inputs: { text: lastQuestion } },
      fields: [PINECONE_TEXT_FIELD, "answer", "parent_id"],
    });
    const hit = search.result.hits[0];
    if (!hit) throw new Error("Pinecone returned no hits (is the index ingested?)");
    const fields = hit.fields as Record<string, string>;
    console.log(`match ${hit._id} score=${hit._score.toFixed(3)}`);

    const client = new Anthropic({ apiKey: c.env.ANTHROPIC_API_KEY });
    const response = await client.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: CLAUDE_MAX_TOKENS,
      output_config: { effort: CLAUDE_EFFORT },
      system: buildSystemPrompt({
        question: fields[PINECONE_TEXT_FIELD],
        answer: fields.answer,
      }),
      // Нагадування після останнього питання: у system prompt правило мови
      // губиться, коли історія іншою мовою або FAQ польською.
      messages: [...messages, { role: "system", content: LANGUAGE_REMINDER }],
    });

    const answer = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!answer) throw new Error(`Empty answer from Claude, stop_reason=${response.stop_reason}`);

    return c.json({ answer });
  } catch (err) {
    console.error("/api/chat failed:", err);
    return c.json({ error: UNAVAILABLE }, 502);
  }
});

export default app;
