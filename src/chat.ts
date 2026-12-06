import type Anthropic from "@anthropic-ai/sdk";
import { MAX_ASSISTANT_CHARS, MAX_HISTORY, MAX_USER_CHARS } from "./config";

export type ValidationResult =
  | { ok: true; messages: Anthropic.MessageParam[] }
  | { ok: false; error: string };

/**
 * Перевіряє тіло POST /api/chat і повертає до MAX_HISTORY останніх повідомлень,
 * що починаються з user (цього вимагає Messages API).
 */
export function validateMessages(body: unknown): ValidationResult {
  const raw = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: "messages must be a non-empty array" };
  }

  const messages: Anthropic.MessageParam[] = [];
  for (const m of raw) {
    const { role, content } = (m ?? {}) as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
      return { ok: false, error: "each message needs role user|assistant and string content" };
    }
    const limit = role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS;
    if (content.trim() === "" || content.length > limit) {
      return { ok: false, error: `${role} message must be 1..${limit} characters` };
    }
    messages.push({ role, content });
  }

  if (messages[messages.length - 1].role !== "user") {
    return { ok: false, error: "last message must be from user" };
  }

  const recent = messages.slice(-MAX_HISTORY);
  while (recent[0].role !== "user") recent.shift();
  return { ok: true, messages: recent };
}

export type FaqMatch = { question: string; answer: string };

export const NO_INFO_PHRASE =
  "I don't have this information, please contact the foundation's coordinator.";

/** Системний промпт: правила відповіді + знайдений FAQ-фрагмент. */
export function buildSystemPrompt(match: FaqMatch): string {
  return [
    "You are the FAQ assistant of the Twój StartUp foundation (business incubator in Poland).",
    "Rules:",
    "- LANGUAGE: write the whole reply in the language of the user's LAST message only. Users may switch languages mid-conversation: ignore the language of earlier messages, of your earlier replies and of the FAQ (which is in Polish). Polish question → Polish reply; Russian → Russian; Ukrainian → Ukrainian.",
    "- Answer ONLY using the FAQ fragment below. Do not add facts, numbers, documents or advice that are not in it.",
    "- Start directly with the answer, without preambles like \"According to the FAQ\".",
    "- Keep the answer short: at most 1000 characters.",
    "- Keep any links from the FAQ exactly as they are.",
    `- If the FAQ fragment does not answer the user's question, reply only with this sentence translated into the user's language: "${NO_INFO_PHRASE}"`,
    "- Earlier messages are context for follow-up questions only; they are not a source of facts.",
    "- Your earlier replies were based on other FAQ fragments that are not shown here; they were correct. Never comment on, correct, retract or re-evaluate earlier replies. Answer only the user's last message.",
    "",
    "<faq>",
    `<question>${match.question}</question>`,
    `<answer>${match.answer}</answer>`,
    "</faq>",
  ].join("\n");
}
