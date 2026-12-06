// Одноразово: .agents/propose/faq.json → Pinecone (integrated embedding).
// Запуск: npm run ingest (ключ PINECONE_API_KEY — у .env).
import { existsSync, readFileSync } from "node:fs";
import { Pinecone } from "@pinecone-database/pinecone";
import {
  EMBED_MODEL,
  PINECONE_INDEX_NAME,
  PINECONE_NAMESPACE,
  PINECONE_TEXT_FIELD,
} from "../src/config";
import { buildRecords, type FaqEntry } from "../src/faq";

const FAQ_PATH = ".agents/propose/faq.json";
const BATCH_SIZE = 96; // ліміт upsertRecords для integrated index

if (existsSync(".env")) process.loadEnvFile(".env");
const apiKey = process.env.PINECONE_API_KEY;
if (!apiKey) {
  console.error("PINECONE_API_KEY не задано: заповни .env (див. .env.example).");
  process.exit(1);
}

const faq: FaqEntry[] = JSON.parse(readFileSync(FAQ_PATH, "utf8"));
const records = buildRecords(faq);

const pc = new Pinecone({ apiKey });

// Створює індекс, якщо його ще немає; наявний не чіпає.
await pc.indexes.createForModel({
  name: PINECONE_INDEX_NAME,
  cloud: "aws",
  region: "us-east-1",
  embed: { model: EMBED_MODEL, fieldMap: { text: PINECONE_TEXT_FIELD } },
  waitUntilReady: true,
  suppressConflicts: true,
});

const index = pc.index({ name: PINECONE_INDEX_NAME, namespace: PINECONE_NAMESPACE });

for (let i = 0; i < records.length; i += BATCH_SIZE) {
  const batch = records.slice(i, i + BATCH_SIZE);
  await index.upsertRecords({ records: batch });
  console.log(`upsert ${i + batch.length}/${records.length}`);
}

console.log(`Готово: ${records.length} записів у індексі "${PINECONE_INDEX_NAME}".`);
