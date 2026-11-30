import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_TITLE = "Человек дня 🌟";
export const MAX_TITLE_UNITS = 80;
const BUTTON_UNITS = 64;

export function displayTitle(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function matchKey(title: string): string {
  return title.toLocaleLowerCase("ru");
}

export function titleIssue(raw: string): "empty" | "too_long" | null {
  const title = displayTitle(raw);
  if (title === "") return "empty";
  if (title.length > MAX_TITLE_UNITS) return "too_long";
  return null;
}

export type ListedPrize = {
  id: string;
  title: string;
  matchKey: string;
};

export function prizeChoices(
  prizes: readonly ListedPrize[],
  typed: string,
): { kind: "too_long" } | { kind: "list"; rows: ListedPrize[]; createTitle: string | null } {
  const title = displayTitle(typed);
  if (title === "") return { kind: "list", rows: prizes.slice(0, 8), createTitle: null };
  if (title.length > MAX_TITLE_UNITS) return { kind: "too_long" };
  const key = matchKey(title);
  const exact = prizes.find((prize) => prize.matchKey === key);
  if (exact) return { kind: "list", rows: [exact], createTitle: null };
  const needle = searchFold(title);
  const rows = prizes.filter((prize) => searchFold(prize.title).includes(needle)).slice(0, 30);
  return { kind: "list", rows, createTitle: title };
}

function searchFold(value: string): string {
  return matchKey(displayTitle(value)).replace(/-/g, " ").replace(/\s+/g, " ");
}

export function buttonLabel(title: string, number: number): string {
  const prefix = `${number}. `;
  const room = BUTTON_UNITS - prefix.length;
  const body = title.length <= room ? title : title.slice(0, room);
  return `${prefix}${body}`;
}

export function prizeToken(chatId: string): string {
  return Buffer.from(chatId, "utf8").toString("base64url");
}

export function chatIdFromToken(token: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  let chatId: string;
  try {
    chatId = Buffer.from(token, "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (!/^-?\d+$/.test(chatId)) return null;
  if (prizeToken(chatId) !== token) return null;
  return chatId;
}

export function prizeLink(username: string, chatId: string): string {
  return `https://t.me/${username}/prize?startapp=${prizeToken(chatId)}`;
}

export function prizeListLink(username: string, chatId: string): string {
  return `https://t.me/${username}/prize?startapp=all-${prizeToken(chatId)}`;
}

export function chatIdFromStartParam(start: string): string | null {
  const token = start.startsWith("all-") ? start.slice(4) : start;
  return chatIdFromToken(token);
}

export type InitData = {
  userId: string;
  chatId: string;
};

export function verifyInitData(initData: string, botToken: string): InitData | null {
  if (initData === "" || botToken === "") return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-fA-F]{64}$/.test(hash)) return null;
  const pairs: [string, string][] = [];
  for (const [key, value] of params) {
    if (key === "hash") continue;
    pairs.push([key, value]);
  }
  pairs.sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
  const check = pairs.map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computed = createHmac("sha256", secret).update(check).digest("hex");
  const left = Buffer.from(computed, "utf8");
  const right = Buffer.from(hash.toLowerCase(), "utf8");
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  const userRaw = params.get("user");
  const start = params.get("start_param");
  if (!userRaw || !start) return null;
  const chatId = chatIdFromStartParam(start);
  if (!chatId) return null;
  let userId: string;
  try {
    const user = JSON.parse(userRaw) as { id?: unknown };
    if (typeof user.id === "number" && Number.isSafeInteger(user.id)) userId = String(user.id);
    else return null;
  } catch {
    return null;
  }
  return { userId, chatId };
}
