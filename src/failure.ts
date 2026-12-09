import { GrammyError } from "grammy";
import { ru } from "./copy.js";

const unreachableCodes = new Set([
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "08007",
  "08P01",
  "57P01",
  "57P02",
  "57P03",
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ECONNRESET",
  "ENETUNREACH",
]);

export function failureLine(error: unknown, secrets: { token: string; databaseUrl: string; aiKey?: string }): string {
  if (isTooManyConnections(error)) return ru.dbBusy;
  if (isDatabaseUnreachable(error)) return ru.dbDown;
  if (error instanceof GrammyError) return ru.telegramRejected;
  const message = error instanceof Error ? error.message : String(error);
  const first = message.split("\n")[0] ?? "";
  return `Ошибка: ${stripSecrets(first, secrets).slice(0, 120)}`;
}

export function logFailure(entry: {
  action: string;
  chatId: string;
  userId: string;
  error: unknown;
}): void {
  const error = entry.error instanceof Error ? entry.error : new Error(String(entry.error));
  console.error(
    JSON.stringify({
      time: new Date().toISOString(),
      action: entry.action,
      chatId: entry.chatId,
      userId: entry.userId,
      message: error.message,
      stack: error.stack ?? "",
    }),
  );
}

export function logStartupFailure(error: unknown): void {
  if (error instanceof Error) {
    console.error(error.stack ?? error.message);
    return;
  }
  console.error(String(error));
}

export async function reportFailure(
  error: unknown,
  context: {
    action: string;
    chatId: string;
    userId: string;
    token: string;
    databaseUrl: string;
    aiKey?: string;
  },
  send: (text: string) => Promise<void>,
): Promise<void> {
  logFailure({ action: context.action, chatId: context.chatId, userId: context.userId, error });
  try {
    await send(
      failureLine(error, { token: context.token, databaseUrl: context.databaseUrl, aiKey: context.aiKey }),
    );
  } catch (sendError) {
    logFailure({
      action: context.action,
      chatId: context.chatId,
      userId: context.userId,
      error: sendError,
    });
  }
}

function isTooManyConnections(error: unknown): boolean {
  return nodes(error).some((node) => {
    if (codeOf(node) === "53300") return true;
    const message = messageOf(node);
    return message.includes("53300") || message.toLowerCase().includes("too many clients");
  });
}

function isDatabaseUnreachable(error: unknown): boolean {
  return nodes(error).some((node) => {
    if (unreachableCodes.has(codeOf(node))) return true;
    const message = messageOf(node);
    return (
      message.includes("ECONNREFUSED") ||
      message.includes("ENOTFOUND") ||
      message.includes("ETIMEDOUT") ||
      message.includes("Connection terminated") ||
      message.includes("getaddrinfo")
    );
  });
}

function nodes(error: unknown): object[] {
  const seen = new Set<unknown>();
  const out: object[] = [];
  const queue: unknown[] = [error];
  while (queue.length > 0) {
    const current = queue.shift();
    if (typeof current !== "object" || current === null || seen.has(current)) continue;
    seen.add(current);
    out.push(current);
    const record = current as { cause?: unknown; errors?: unknown };
    if ("cause" in record) queue.push(record.cause);
    if (Array.isArray(record.errors)) queue.push(...record.errors);
  }
  return out;
}

function codeOf(node: object): string {
  const code = (node as { code?: unknown }).code;
  return typeof code === "string" ? code : "";
}

function messageOf(node: object): string {
  const message = (node as { message?: unknown }).message;
  return typeof message === "string" ? message : "";
}

function stripSecrets(text: string, secrets: { token: string; databaseUrl: string; aiKey?: string }): string {
  const parts = [secrets.token, secrets.databaseUrl, secrets.aiKey ?? ""];
  try {
    const url = new URL(secrets.databaseUrl);
    parts.push(url.host, url.hostname);
  } catch {
    // The database string is not a URL.
  }
  let out = text;
  for (const part of parts) {
    if (part !== "") out = out.split(part).join("");
  }
  return out;
}
