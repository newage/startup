import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildRecords, type FaqEntry } from "../src/faq";

const faq: FaqEntry[] = JSON.parse(
  readFileSync(".agents/propose/faq.json", "utf8"),
);

describe("buildRecords", () => {
  const records = buildRecords(faq);

  it("створює запис на кожен варіант питання", () => {
    expect(records).toHaveLength(384);
  });

  it("має унікальні детерміновані id", () => {
    expect(new Set(records.map((r) => r._id)).size).toBe(records.length);
    expect(records[0]._id).toBe("twojstartup-faq-01-q0");
  });

  it("несе однакову відповідь у межах parent_id", () => {
    for (const entry of faq) {
      const answers = new Set(
        records.filter((r) => r.parent_id === entry.parent_id).map((r) => r.answer),
      );
      expect([...answers]).toEqual([entry.text]);
    }
  });
});
