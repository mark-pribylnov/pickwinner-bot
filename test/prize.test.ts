import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  DEFAULT_TITLE,
  chatIdFromStartParam,
  chatIdFromToken,
  displayTitle,
  matchKey,
  prizeChoices,
  prizeLink,
  prizeListLink,
  prizeToken,
  titleIssue,
  verifyInitData,
  type ListedPrize,
} from "../src/prize.js";

test("a title keeps case, collapses space, and treats ё as its own letter", () => {
  assert.equal(displayTitle("  Prize \t  1\n"), "Prize 1");
  assert.equal(matchKey(displayTitle("Пидор дня")), "пидор дня");
  assert.equal(matchKey(displayTitle("  ПИДОР   ДНЯ ")), "пидор дня");
  assert.notEqual(matchKey("ёлка"), matchKey("елка"));
  assert.equal(matchKey("Ёлка"), "ёлка");
  assert.equal(titleIssue("   "), "empty");
  assert.equal(titleIssue("а".repeat(80)), null);
  assert.equal(titleIssue("а".repeat(81)), "too_long");
  assert.equal(titleIssue("😀".repeat(80)), "too_long");
});

test("the default title keeps the star in its match key", () => {
  assert.equal(DEFAULT_TITLE, "Человек дня 🌟");
  assert.equal(matchKey(DEFAULT_TITLE), "человек дня 🌟");
  assert.notEqual(matchKey("Человек дня"), matchKey(DEFAULT_TITLE));
  assert.equal(matchKey(displayTitle("  ЧЕЛОВЕК   ДНЯ 🌟 ")), "человек дня 🌟");
});

test("search keeps a hyphen distinct and still shows the spaced prize", () => {
  const prizes: ListedPrize[] = [
    { id: "1", title: "Prize 1", matchKey: "prize 1" },
    { id: "2", title: "Другой", matchKey: "другой" },
  ];
  const typed = prizeChoices(prizes, "Prize-1");
  assert.equal(typed.kind, "list");
  if (typed.kind === "list") {
    assert.deepEqual(typed.rows.map((row) => row.title), ["Prize 1"]);
    assert.equal(typed.createTitle, "Prize-1");
  }
  const exact = prizeChoices(prizes, "  prize   1 ");
  assert.equal(exact.kind, "list");
  if (exact.kind === "list") {
    assert.deepEqual(exact.rows.map((row) => row.id), ["1"]);
    assert.equal(exact.createTitle, null);
  }
  const blank = prizeChoices(prizes, "  ");
  assert.equal(blank.kind, "list");
  if (blank.kind === "list") {
    assert.equal(blank.rows.length, 2);
    assert.equal(blank.createTitle, null);
  }
});

test("the prize link is the base64url of the group id and opens at full height", () => {
  const chatId = "-1001234567890";
  const token = prizeToken(chatId);
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  assert.equal(chatIdFromToken(token), chatId);
  assert.equal(chatIdFromToken("@@@"), null);
  const link = prizeLink("pickwinner_bot", chatId);
  assert.equal(link, `https://t.me/pickwinner_bot/prize?startapp=${token}`);
  assert.equal(link.includes("mode=compact"), false);
});

test("init data is accepted only with a valid signature and group token", () => {
  const token = "123:abc";
  const chatId = "-100";
  const init = signedInit(token, chatId, 5);
  assert.deepEqual(verifyInitData(init, token), { userId: "5", chatId });
  const params = new URLSearchParams(init);
  params.set("hash", "a".repeat(64));
  assert.equal(verifyInitData(params.toString(), token), null);
  assert.equal(verifyInitData(init, "999:other"), null);
  assert.equal(verifyInitData("", token), null);
});

test("the list link prefixes the group token with all-", () => {
  const chatId = "-1001234567890";
  const token = prizeToken(chatId);
  assert.equal(chatIdFromStartParam(token), chatId);
  assert.equal(chatIdFromStartParam(`all-${token}`), chatId);
  assert.equal(chatIdFromStartParam(`nope-${token}`), null);
  assert.equal(chatIdFromStartParam("nope"), null);
  assert.equal(chatIdFromStartParam("all-"), null);
  assert.equal(chatIdFromStartParam("all-@@@"), null);
  const link = prizeListLink("pickwinner_bot", chatId);
  assert.equal(link, `https://t.me/pickwinner_bot/prize?startapp=all-${token}`);
  assert.equal(link.includes("mode=compact"), false);
  const init = signedInit("123:abc", chatId, 5, `all-${token}`);
  assert.deepEqual(verifyInitData(init, "123:abc"), { userId: "5", chatId });
  const broken = signedInit("123:abc", chatId, 5, "nope");
  assert.equal(verifyInitData(broken, "123:abc"), null);
});

function signedInit(botToken: string, chatId: string, userId: number, startParam = prizeToken(chatId)): string {
  const fields: [string, string][] = [
    ["auth_date", "1710000000"],
    ["query_id", "AAE"],
    ["start_param", startParam],
    ["user", JSON.stringify({ id: userId, first_name: "Alex", username: "alex" })],
  ];
  const check = [...fields]
    .sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  const params = new URLSearchParams();
  for (const [key, value] of fields) params.set(key, value);
  params.set("hash", hash);
  return params.toString();
}
