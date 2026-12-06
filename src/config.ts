// Захардкоджені налаштування (див. openspec/changes/faq-chat-rag/decisions.md).
export const PINECONE_INDEX_NAME = "startup-faq";
export const PINECONE_TEXT_FIELD = "text";
export const PINECONE_NAMESPACE = "__default__";
export const EMBED_MODEL = "multilingual-e5-large";

export const CLAUDE_MODEL = "claude-haiku-5-5";
export const CLAUDE_EFFORT = "low";
export const CLAUDE_MAX_TOKENS = 1024;

export const MAX_HISTORY = 3;
export const MAX_USER_CHARS = 500;
export const MAX_ASSISTANT_CHARS = 1500;
