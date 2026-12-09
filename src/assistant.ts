import type { Pool } from "pg";
import { askAi, buildPrompt, type FetchLike } from "./ai.js";
import type { AiConfig } from "./config.js";
import { ru } from "./copy.js";
import { gameFacts } from "./facts.js";
import { logFailure } from "./failure.js";
import type { Actor } from "./game.js";
import { textReply, type Reply } from "./reply.js";

export async function ask(
  pool: Pool,
  ai: AiConfig | null,
  sender: Actor,
  text: string,
  now: Date,
  fetchImpl?: FetchLike,
): Promise<Reply> {
  const question = text.trim();
  if (question === "") return textReply(ru.aiEmpty);
  if (ai === null) return textReply(ru.aiOff);

  const facts = await gameFacts(pool, sender, now);
  const result = await askAi(ai, buildPrompt(facts, sender, question), fetchImpl);
  if (result.ok) return textReply(result.text);

  logFailure({
    action: "ai",
    chatId: sender.chatId,
    userId: sender.userId,
    error: new Error(`ai ${result.reason}: ${result.detail}`),
  });
  return textReply(result.reason === "rate_limit" ? ru.aiBusy : ru.aiFailed);
}
