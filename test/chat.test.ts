import { describe, expect, it } from "vitest";
import { buildSystemPrompt, NO_INFO_PHRASE, validateMessages } from "../src/chat";

const user = (content: string) => ({ role: "user", content });
const assistant = (content: string) => ({ role: "assistant", content });

describe("validateMessages", () => {
  it("приймає одне питання", () => {
    const r = validateMessages({ messages: [user("Які документи потрібні?")] });
    expect(r).toEqual({ ok: true, messages: [user("Які документи потрібні?")] });
  });

  it("відхиляє питання користувача на 501 символ", () => {
    expect(validateMessages({ messages: [user("a".repeat(501))] }).ok).toBe(false);
  });

  it("приймає довгу відповідь асистента в історії", () => {
    const r = validateMessages({
      messages: [user("q1"), assistant("a".repeat(900)), user("q2")],
    });
    expect(r.ok).toBe(true);
  });

  it("відхиляє відповідь асистента понад 1500 символів", () => {
    const r = validateMessages({
      messages: [user("q1"), assistant("a".repeat(1501)), user("q2")],
    });
    expect(r.ok).toBe(false);
  });

  it("відхиляє, якщо останнє повідомлення від асистента", () => {
    expect(validateMessages({ messages: [user("q"), assistant("a")] }).ok).toBe(false);
  });

  it("відхиляє невалідну форму", () => {
    expect(validateMessages(null).ok).toBe(false);
    expect(validateMessages({ messages: [] }).ok).toBe(false);
    expect(validateMessages({ messages: [{ role: "system", content: "x" }] }).ok).toBe(false);
    expect(validateMessages({ messages: [{ role: "user", content: 1 }] }).ok).toBe(false);
  });

  it("лишає 3 останні з 5 і починає з user", () => {
    const r = validateMessages({
      messages: [user("q1"), assistant("a1"), user("q2"), assistant("a2"), user("q3")],
    });
    // 3 останні: q2, a2, q3
    expect(r).toEqual({ ok: true, messages: [user("q2"), assistant("a2"), user("q3")] });
  });

  it("відкидає assistant на початку після обрізання", () => {
    const r = validateMessages({
      messages: [user("q1"), assistant("a1"), user("q2"), user("q3")],
    });
    // 3 останні: a1, q2, q3 → без a1
    expect(r).toEqual({ ok: true, messages: [user("q2"), user("q3")] });
  });
});

describe("buildSystemPrompt", () => {
  const prompt = buildSystemPrompt({
    question: "Jakie dokumenty są potrzebne?",
    answer: "Umowa współpracy... https://youtu.be/gV-mFjdN3Fo?t=11",
  });

  it("містить FAQ-фрагмент", () => {
    expect(prompt).toContain("Jakie dokumenty są potrzebne?");
    expect(prompt).toContain("https://youtu.be/gV-mFjdN3Fo?t=11");
  });

  it("містить усі правила", () => {
    expect(prompt).toContain("ONLY using the FAQ fragment");
    expect(prompt).toContain("language of the user's LAST message");
    expect(prompt).toContain("1000 characters");
    expect(prompt).toContain("links");
    expect(prompt).toContain("Never comment on, correct, retract or re-evaluate earlier replies");
    expect(prompt).toContain(NO_INFO_PHRASE);
    expect(NO_INFO_PHRASE).toContain("coordinator");
  });
});
