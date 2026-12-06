import { PINECONE_TEXT_FIELD } from "./config";

export type FaqEntry = {
  parent_id: string;
  type: string;
  text: string;
  questions: string[];
};

export type FaqRecord = {
  _id: string;
  [PINECONE_TEXT_FIELD]: string;
  answer: string;
  parent_id: string;
};

/** Один запис індексу на кожен варіант питання; відповідь дублюється навмисно. */
export function buildRecords(faq: FaqEntry[]): FaqRecord[] {
  return faq.flatMap((entry) =>
    entry.questions.map((question, i) => ({
      _id: `${entry.parent_id}-q${i}`,
      [PINECONE_TEXT_FIELD]: question,
      answer: entry.text,
      parent_id: entry.parent_id,
    })),
  );
}
