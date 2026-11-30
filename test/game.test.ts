import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Pool } from "pg";
import { closePool, createPool, deletePrize, getActivePrize, getPick, listPlayers, listPrizes, migrate, tryRecordWin } from "../src/db.js";
import {
  allTimeStats,
  botEntered,
  choosePrize,
  meStats,
  memberJoined,
  memberLeft,
  play,
  prizeCommand,
  register,
  sublimeStats,
  totalStats,
  yearStats,
} from "../src/game.js";
import { textReply } from "../src/reply.js";
import type { MemberView } from "../src/members.js";
import { testDatabaseUrl } from "./postgres.js";

let pool: Pool;

test.before(async () => {
  pool = createPool(await testDatabaseUrl());
  await migrate(pool);
});

test.after(async () => {
  if (pool) await closePool(pool);
});

const stay = (username: string, firstName: string): MemberView => ({
  state: "in",
  username,
  firstName,
});

async function prizeId(chatId: string): Promise<string> {
  const prize = await getActivePrize(pool, chatId);
  if (!prize) throw new Error("missing prize");
  return prize.id;
}

test("one registered player does not use up the day", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  assert.deepEqual(await register(pool, alex), textReply("Вы в игре."));
  assert.deepEqual(await register(pool, alex), textReply("Эй, ты уже в игре!"));
  const reply = await play(pool, alex, {
    now: new Date("2026-11-24T12:00:00.000Z"),
    randomIndex: () => 0,
    scriptIndex: () => 0,
    lookup: async () => stay("alex", "Alex"),
  });
  assert.deepEqual(reply, textReply("Нужен ещё один игрок."));
  assert.equal(await getPick(pool, chatId, await prizeId(chatId), "2026-11-24"), null);
});

test("an unregistered person cannot play", async () => {
  const chatId = randomUUID();
  await register(pool, { chatId, userId: "2", username: "sam", firstName: "Sam" });
  await register(pool, { chatId, userId: "3", username: "jordan", firstName: "Jordan" });
  const reply = await play(
    pool,
    { chatId, userId: "1", username: "alex", firstName: "Alex" },
    {
      now: new Date("2026-11-24T12:00:00.000Z"),
      randomIndex: () => 0,
      scriptIndex: () => 0,
      lookup: async (userId) => stay(userId, userId),
    },
  );
  assert.deepEqual(reply, textReply("Сначала зарегистрируйтесь: /reg"));
  assert.equal(await getPick(pool, chatId, await prizeId(chatId), "2026-11-24"), null);
});

test("the sender can win, and a second draw the same day names them", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  const now = new Date("2026-11-24T12:00:00.000Z");
  const lookup = async (userId: string) => stay(userId === "1" ? "alex" : "sam", userId === "1" ? "Alex" : "Sam");
  const first = await play(pool, alex, { now, randomIndex: () => 0, scriptIndex: () => 0, lookup });
  assert.equal(first.kind, "skit");
  if (first.kind === "skit") {
    assert.equal(first.scriptIndex, 0);
    assert.equal(first.userId, "1");
    assert.equal(first.reveal.slice(first.mentionOffset, first.mentionOffset + first.mentionLength), "@alex");
  }
  const second = await play(pool, sam, { now, randomIndex: () => 0, scriptIndex: () => 3, lookup });
  assert.deepEqual(
    second,
    textReply("Согласно моей информации, по результатам сегодняшнего розыгрыша «Человек дня 🌟» — alex!"),
  );
  const players = new Map((await listPlayers(pool, chatId)).map((player) => [player.userId, player]));
  assert.equal(players.get("1")?.score, 0);
  assert.equal(players.get("2")?.score, 0);
  if (first.kind === "skit") assert.equal(first.reveal, "Человек дня 🌟 — @alex");
});

test("the game day turns over at Moscow midnight", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  const lookup = async (userId: string) =>
    stay(userId === "1" ? "alex" : "sam", userId === "1" ? "Alex" : "Sam");
  const before = await play(pool, alex, {
    now: new Date("2026-11-24T20:59:00.000Z"),
    randomIndex: () => 0,
    scriptIndex: () => 0,
    lookup,
  });
  assert.equal(before.kind, "skit");
  assert.equal((await getPick(pool, chatId, await prizeId(chatId), "2026-11-24"))?.userId, "1");
  const after = await play(pool, sam, {
    now: new Date("2026-11-24T21:00:00.000Z"),
    randomIndex: () => 1,
    scriptIndex: () => 0,
    lookup,
  });
  assert.equal(after.kind, "skit");
  assert.equal((await getPick(pool, chatId, await prizeId(chatId), "2026-11-25"))?.userId, "2");
});

test("leaving keeps the score, and rejoining does not register", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  await pool.query("UPDATE players SET score = 4 WHERE chat_id = $1 AND user_id = '2'", [chatId]);
  await memberLeft(pool, chatId, "2");
  const reply = await play(pool, alex, {
    now: new Date("2026-11-24T12:00:00.000Z"),
    randomIndex: () => 0,
    scriptIndex: () => 0,
    lookup: async () => stay("alex", "Alex"),
  });
  assert.deepEqual(reply, textReply("Нужен ещё один игрок."));
  await memberJoined(pool, { chatId, userId: "2", username: "samuel", firstName: "Samuel" });
  const afterJoin = (await listPlayers(pool, chatId)).find((player) => player.userId === "2");
  assert.equal(afterJoin?.registered, false);
  assert.equal(afterJoin?.score, 4);
  assert.equal(afterJoin?.username, "samuel");
  assert.deepEqual(
    await register(pool, { chatId, userId: "2", username: "samuel", firstName: "Samuel" }),
    textReply("Вы в игре."),
  );
  const afterRegister = (await listPlayers(pool, chatId)).find((player) => player.userId === "2");
  assert.equal(afterRegister?.score, 4);
  assert.equal(afterRegister?.registered, true);
});

test("regular stats count only this bot's picks", async () => {
  const chatId = randomUUID();
  await register(pool, { chatId, userId: "1", username: "mark_pribylnov", firstName: "Mark" });
  await register(pool, { chatId, userId: "2", username: "davidovich_sales", firstName: "Vlad" });
  await pool.query(
    `UPDATE players
     SET imported_all_time = 146, imported_year = 36, imported_for_year = 2026, score = 1
     WHERE chat_id = $1 AND user_id = '1'`,
    [chatId],
  );
  await tryRecordWin(pool, chatId, await prizeId(chatId), "2026-11-24", "1");
  const actor = { chatId, userId: "2", username: "davidovich_sales", firstName: "Vlad" };
  const during = await yearStats(pool, actor, new Date("2026-11-24T12:00:00.000Z"));
  const after = await yearStats(pool, actor, new Date("2026-12-31T21:00:00.000Z"));
  assert.equal(during.kind, "text");
  assert.equal(after.kind, "text");
  if (during.kind === "text" && after.kind === "text") {
    assert.match(during.text, /1\. mark_pribylnov — 1 раз\(а\)/);
    assert.doesNotMatch(during.text, /146|36|37/);
    assert.doesNotMatch(after.text, /mark_pribylnov/);
  }
  const all = await allTimeStats(pool, actor, new Date("2026-12-31T21:00:00.000Z"));
  const mine = await meStats(pool, { chatId, userId: "1", username: "mark_pribylnov", firstName: "Mark" });
  if (all.kind === "text") {
    assert.match(all.text, /mark_pribylnov — 1 раз\(а\)/);
    assert.doesNotMatch(all.text, /146|147/);
  }
  if (mine.kind === "text") {
    assert.equal(mine.text, "@mark_pribylnov, «Человек дня 🌟» — 1 раз.\nПо всем призам вместе — 1 раз.");
  }
});

test("sublime stats show the imported all-time total and stay separate", async () => {
  const chatId = randomUUID();
  await register(pool, { chatId, userId: "1", username: "mark_pribylnov", firstName: "Mark" });
  await register(pool, { chatId, userId: "2", username: "zjvox", firstName: "Влад" });
  await pool.query(
    `UPDATE players
     SET imported_all_time = 147, score = 1
     WHERE chat_id = $1 AND user_id = '1'`,
    [chatId],
  );
  await pool.query(
    `UPDATE players
     SET imported_all_time = 161, score = 2
     WHERE chat_id = $1 AND user_id = '2'`,
    [chatId],
  );
  const reply = await sublimeStats(pool, { chatId, userId: "1", username: "mark_pribylnov", firstName: "Mark" });
  assert.equal(reply.kind, "text");
  if (reply.kind === "text") {
    assert.equal(
      reply.text,
      [
        "Топ-10 пидоров Sublime за все время:",
        "1. zjvox — 161 раз(а)",
        "2. mark_pribylnov — 147 раз(а)",
        "",
        "Всего участников — 2",
        "",
        "Это статистика старого бота Sublime. Эти числа не учитываются в статистике Pickwinner.",
      ].join("\n"),
    );
  }
});

test("a leaver stays on the board and an empty chat does not", async () => {
  const chatId = randomUUID();
  const actor = { chatId, userId: "9", username: "nobody", firstName: "Nobody" };
  const empty = await meStats(pool, actor);
  assert.equal(empty.kind, "text");
  if (empty.kind === "text") {
    assert.equal(empty.text, "@nobody, «Человек дня 🌟» — 0 раз.\nПо всем призам вместе — 0 раз.");
  }
  const noRows = await yearStats(pool, actor, new Date("2026-11-24T12:00:00.000Z"));
  assert.equal(noRows.kind, "text");
  if (noRows.kind === "text") assert.equal(noRows.text, "Пока никто не зарегистрирован.");

  await register(pool, { chatId, userId: "2", username: "sam", firstName: "Sam" });
  await tryRecordWin(pool, chatId, await prizeId(chatId), "2026-11-24", "2");
  await pool.query(
    "UPDATE players SET score = 4, registered = false WHERE chat_id = $1 AND user_id = '2'",
    [chatId],
  );
  const board = await allTimeStats(pool, actor);
  assert.equal(board.kind, "text");
  if (board.kind === "text") {
    assert.match(board.text, /sam — 1 раз\(а\)/);
    assert.doesNotMatch(board.text, /— 4 раз/);
    assert.match(board.text, /Всего участников — 0/);
  }
});

test("a leaver with a pick this Moscow year is on the year board", async () => {
  const chatId = randomUUID();
  await register(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  await register(pool, { chatId, userId: "2", username: "sam", firstName: "Sam" });
  await tryRecordWin(pool, chatId, await prizeId(chatId), "2026-11-24", "2");
  await memberLeft(pool, chatId, "2");
  const actor = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const board = await yearStats(pool, actor, new Date("2026-11-27T12:00:00.000Z"));
  assert.equal(board.kind, "text");
  if (board.kind === "text") {
    assert.match(board.text, /1\. sam — 1 раз\(а\)/);
    assert.match(board.text, /Всего участников — 1/);
    assert.match(board.text, /^Топ-10 за текущий год — Человек дня 🌟:/);
  }
});

const drawOpts = (index: number) => ({
  now: new Date("2026-11-24T12:00:00.000Z"),
  randomIndex: () => index,
  scriptIndex: () => 0,
  lookup: async (userId: string) => stay(userId === "1" ? "alex" : "sam", userId === "1" ? "Alex" : "Sam"),
});

test("two prizes can each have a winner on the same Moscow date", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  const first = await play(pool, alex, drawOpts(0));
  assert.equal(first.kind, "skit");
  assert.deepEqual(
    await prizeCommand(pool, alex, "Кот", "pickwinner_bot"),
    textReply("Активный приз: Кот"),
  );
  const second = await play(pool, alex, drawOpts(0));
  assert.equal(second.kind, "skit");
  if (second.kind === "skit") assert.equal(second.reveal, "Кот — @alex");
  const again = await play(pool, sam, drawOpts(1));
  assert.equal(again.kind, "text");
  const prizes = await listPrizes(pool, chatId);
  assert.equal(prizes.length, 2);
  const day = "2026-11-24";
  const winners = await Promise.all(prizes.map((prize) => getPick(pool, chatId, prize.id, day)));
  assert.deepEqual(winners.map((winner) => winner?.userId).sort(), ["1", "1"]);
});

test("two simultaneous draws for one prize produce one win", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  const replies = await Promise.all([play(pool, alex, drawOpts(0)), play(pool, sam, drawOpts(0))]);
  const skits = replies.filter((reply) => reply.kind === "skit");
  const lines = replies.filter((reply) => reply.kind === "text");
  assert.equal(skits.length, 1);
  assert.equal(lines.length, 1);
  if (lines[0]?.kind === "text") {
    assert.equal(lines[0].text, "Согласно моей информации, по результатам сегодняшнего розыгрыша «Человек дня 🌟» — alex!");
  }
  const wins = await pool.query(`SELECT COUNT(*)::int AS n FROM picks WHERE chat_id = $1`, [chatId]);
  assert.equal(wins.rows[0]?.n, 1);
});

test("stats stay on the active prize and the total adds every prize except sublime", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  await pool.query(
    `UPDATE players SET imported_all_time = 146 WHERE chat_id = $1 AND user_id = '1'`,
    [chatId],
  );
  await play(pool, alex, drawOpts(0));
  await prizeCommand(pool, alex, "Кот", "pickwinner_bot");
  await play(pool, sam, { ...drawOpts(1), now: new Date("2026-11-24T12:00:00.000Z") });
  const year = await yearStats(pool, alex, new Date("2026-11-24T12:00:00.000Z"));
  const all = await allTimeStats(pool, alex);
  const total = await totalStats(pool, alex);
  const old = await sublimeStats(pool, alex);
  const mine = await meStats(pool, alex);
  assert.equal(year.kind, "text");
  assert.equal(all.kind, "text");
  assert.equal(total.kind, "text");
  assert.equal(mine.kind, "text");
  if (year.kind === "text" && all.kind === "text" && total.kind === "text" && mine.kind === "text" && old.kind === "text") {
    assert.match(year.text, /^Топ-10 за текущий год — Кот:/);
    assert.match(year.text, /sam — 1 раз/);
    assert.doesNotMatch(year.text, /alex/);
    assert.match(all.text, /^Топ-10 за всё время — Кот:/);
    assert.doesNotMatch(all.text, /alex/);
    assert.match(total.text, /^Топ-10 за всё время — все призы вместе:/);
    assert.match(total.text, /Здесь сложены победы во всех призах./);
    assert.match(total.text, /alex — 1 раз/);
    assert.match(total.text, /sam — 1 раз/);
    assert.doesNotMatch(total.text, /146/);
    assert.match(old.text, /alex — 146 раз/);
    assert.equal(mine.text, "@alex, «Кот» — 0 раз.\nПо всем призам вместе — 1 раз.");
  }
  await prizeCommand(pool, alex, "человек   дня 🌟", "pickwinner_bot");
  const back = await allTimeStats(pool, alex);
  if (back.kind === "text") {
    assert.match(back.text, /Топ-10 за всё время — Человек дня 🌟:/);
    assert.match(back.text, /alex — 1 раз/);
    assert.doesNotMatch(back.text, /sam/);
  }
});

test("a prize with players and no wins shows the header and the participant line", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  await register(pool, { chatId, userId: "2", username: "sam", firstName: "Sam" });
  const board = await yearStats(pool, alex, new Date("2026-11-24T12:00:00.000Z"));
  assert.equal(board.kind, "text");
  if (board.kind === "text") {
    assert.equal(board.text, "Топ-10 за текущий год — Человек дня 🌟:\n\nВсего участников — 2");
  }
});

test("case and spaces match a prize, a hyphen stays separate, and length is capped at 80", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  const title = "Я".repeat(80);
  assert.deepEqual(await prizeCommand(pool, alex, `  ${title}  `, "bot"), textReply(`Активный приз: ${title}`));
  assert.equal((await listPrizes(pool, chatId)).some((prize) => prize.title === title), true);
  assert.deepEqual(
    await prizeCommand(pool, alex, `${title}я`, "bot"),
    textReply("Название приза должно быть не длиннее 80 символов."),
  );
  assert.deepEqual(await prizeCommand(pool, alex, "Prize 1", "bot"), textReply("Активный приз: Prize 1"));
  assert.deepEqual(await prizeCommand(pool, alex, "  prize   1 ", "bot"), textReply("Активный приз: Prize 1"));
  assert.deepEqual(await prizeCommand(pool, alex, "Prize-1", "bot"), textReply("Активный приз: Prize-1"));
  const titles = (await listPrizes(pool, chatId)).map((prize) => prize.title);
  assert.equal(titles.includes("Prize 1"), true);
  assert.equal(titles.includes("Prize-1"), true);
  assert.equal(titles.filter((item) => item === "Prize 1").length, 1);
});

test("an unregistered sender cannot switch or create a prize", async () => {
  const chatId = randomUUID();
  const stranger = { chatId, userId: "9", username: "nope", firstName: "Nope" };
  assert.deepEqual(await prizeCommand(pool, stranger, "", "bot"), textReply("Сначала зарегистрируйтесь: /reg"));
  assert.deepEqual(await prizeCommand(pool, stranger, "Кот", "bot"), textReply("Сначала зарегистрируйтесь: /reg"));
  assert.deepEqual(await listPrizes(pool, chatId), []);
  assert.deepEqual(await choosePrize(pool, stranger, randomUUID()), {
    toast: "Сначала зарегистрируйтесь: /reg",
    post: null,
  });
});

test("the prize menu names the active prize and links to the full-height screen", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  await prizeCommand(pool, alex, "Я".repeat(80), "pickwinner_bot");
  const menu = await prizeCommand(pool, alex, "   ", "pickwinner_bot");
  assert.equal(menu.kind, "keyboard");
  if (menu.kind === "keyboard") {
    assert.equal(menu.text, `Активный приз: ${"Я".repeat(80)}\nПоследние призы:`);
    const buttons = menu.rows.flat();
    const callbacks = buttons.filter((button) => "callbackData" in button);
    assert.deepEqual(
      callbacks.map((button) => button.text),
      [`1. ${"Я".repeat(61)}`, "2. Человек дня 🌟"],
    );
    assert.ok(callbacks.every((button) => button.text.length <= 64));
    const links = buttons.filter((button) => "url" in button);
    assert.equal(links[0]?.text, "Найти или создать");
    assert.ok(links[0] && "url" in links[0]);
    if (links[0] && "url" in links[0]) {
      assert.match(links[0].url, /^https:\/\/t\.me\/pickwinner_bot\/prize\?startapp=[A-Za-z0-9_-]+$/);
      assert.equal(links[0].url.includes("startapp=all-"), false);
      assert.equal(links[0].url.includes("mode=compact"), false);
    }
    assert.equal(links[1]?.text, "Все призы");
    assert.ok(links[1] && "url" in links[1]);
    if (links[1] && "url" in links[1]) {
      assert.match(links[1].url, /^https:\/\/t\.me\/pickwinner_bot\/prize\?startapp=all-[A-Za-z0-9_-]+$/);
      assert.equal(links[1].url.includes("mode=compact"), false);
    }
    assert.equal(JSON.stringify(menu).includes("web_app"), false);
  }
  const active = await getActivePrize(pool, chatId);
  if (!active) throw new Error("missing prize");
  assert.deepEqual(await choosePrize(pool, alex, active.id), { toast: "Уже выбран", post: null });
  const logged: string[] = [];
  const original = console.error;
  console.error = (line?: unknown) => {
    logged.push(String(line));
  };
  try {
    const missing = await choosePrize(pool, alex, randomUUID());
    assert.equal(missing.toast, "Этот приз недоступен.");
    assert.equal(missing.post, null);
  } finally {
    console.error = original;
  }
  assert.equal(logged.length, 1);
  assert.match(logged[0] ?? "", new RegExp(chatId));
  assert.match(logged[0] ?? "", /prize unavailable/);
  assert.equal((await getActivePrize(pool, chatId))?.id, active.id);
});

test("deleting the active prize while others remain leaves none chosen", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  assert.equal(await tryRecordWin(pool, chatId, day.id, "2026-11-20", "1"), "recorded");
  assert.deepEqual(await prizeCommand(pool, alex, "Кот", "pickwinner_bot"), textReply("Активный приз: Кот"));
  const cat = await getActivePrize(pool, chatId);
  if (!cat) throw new Error("missing prize");
  assert.equal(await tryRecordWin(pool, chatId, cat.id, "2026-11-21", "2"), "recorded");

  assert.deepEqual(await deletePrize(pool, chatId, day.id), { status: "deleted", title: "Человек дня 🌟" });
  assert.equal((await getActivePrize(pool, chatId))?.id, cat.id);

  assert.deepEqual(await prizeCommand(pool, alex, "человек дня 🌟", "pickwinner_bot"), textReply("Активный приз: Человек дня 🌟"));
  assert.deepEqual(await deletePrize(pool, chatId, day.id), { status: "deleted", title: "Человек дня 🌟" });
  assert.equal(await getActivePrize(pool, chatId), null);
  assert.deepEqual((await listPrizes(pool, chatId)).map((prize) => prize.title), ["Кот"]);

  const menu = await prizeCommand(pool, alex, "   ", "pickwinner_bot");
  assert.equal(menu.kind, "keyboard");
  if (menu.kind === "keyboard") {
    assert.equal(menu.text, "Приз не выбран.\nПоследние призы:");
    const buttons = menu.rows.flat();
    assert.deepEqual(
      buttons.map((button) => button.text),
      ["1. Кот", "Найти или создать", "Все призы"],
    );
  }
  const choose = "Сначала выберите приз: /prize";
  assert.deepEqual(await play(pool, alex, drawOpts(0)), textReply(choose));
  assert.deepEqual(await yearStats(pool, alex, new Date("2026-11-24T12:00:00.000Z")), textReply(choose));
  assert.deepEqual(await allTimeStats(pool, alex), textReply(choose));
  assert.deepEqual(await meStats(pool, alex), textReply(choose));
  assert.equal(await getPick(pool, chatId, cat.id, "2026-11-24"), null);
  const total = await totalStats(pool, alex);
  assert.equal(total.kind, "text");
  if (total.kind === "text") {
    assert.match(total.text, /sam — 1 раз/);
    assert.doesNotMatch(total.text, /alex/);
  }
});

test("the next command after the last live prize brings the same Человек дня 🌟 back", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  assert.equal(await tryRecordWin(pool, chatId, day.id, "2026-11-20", "1"), "recorded");
  assert.deepEqual(await deletePrize(pool, chatId, day.id), { status: "deleted", title: "Человек дня 🌟" });
  assert.equal(await getActivePrize(pool, chatId), null);
  assert.deepEqual(await listPrizes(pool, chatId), []);

  const stranger = await play(pool, { chatId, userId: "9", username: "nope", firstName: "Nope" }, drawOpts(0));
  assert.deepEqual(stranger, textReply("Сначала зарегистрируйтесь: /reg"));
  assert.equal((await getActivePrize(pool, chatId))?.id, day.id);

  const drawn = await play(pool, alex, drawOpts(0));
  assert.equal(drawn.kind, "skit");
  if (drawn.kind === "skit") assert.match(drawn.reveal, /Человек дня 🌟/);
  const wins = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM picks WHERE chat_id = $1 AND prize_id = $2`, [
    chatId,
    day.id,
  ]);
  assert.equal(wins.rows[0]?.n, 2);
});

test("naming a deleted prize restores that same row", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  await prizeCommand(pool, alex, "Кот", "pickwinner_bot");
  await deletePrize(pool, chatId, day.id);
  assert.deepEqual(await prizeCommand(pool, alex, "  ЧЕЛОВЕК   ДНЯ 🌟 ", "pickwinner_bot"), textReply("Активный приз: Человек дня 🌟"));
  assert.equal((await getActivePrize(pool, chatId))?.id, day.id);
  assert.equal((await listPrizes(pool, chatId)).filter((prize) => prize.title === "Человек дня 🌟").length, 1);
});

test("registering again does not bring a deleted prize back", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  assert.deepEqual(await register(pool, alex), textReply("Вы в игре."));
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  assert.equal(day.title, "Человек дня 🌟");
  await deletePrize(pool, chatId, day.id);
  assert.deepEqual(await register(pool, alex), textReply("Эй, ты уже в игре!"));
  assert.equal(await getActivePrize(pool, chatId), null);
  assert.deepEqual(await listPrizes(pool, chatId), []);
  const stored = await pool.query<{ deleted_at: Date | null }>(`SELECT deleted_at FROM prizes WHERE id = $1`, [day.id]);
  assert.ok(stored.rows[0]?.deleted_at);
});

test("the next prize menu after the last custom prize brings Человек дня 🌟 back", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  await prizeCommand(pool, alex, "Кот", "pickwinner_bot");
  const cat = await getActivePrize(pool, chatId);
  if (!cat) throw new Error("missing prize");
  await tryRecordWin(pool, chatId, cat.id, "2026-11-20", "1");
  await deletePrize(pool, chatId, day.id);
  await deletePrize(pool, chatId, cat.id);
  assert.equal(await getActivePrize(pool, chatId), null);

  const menu = await prizeCommand(pool, alex, "", "pickwinner_bot");
  assert.equal(menu.kind, "keyboard");
  if (menu.kind === "keyboard") assert.equal(menu.text, "Активный приз: Человек дня 🌟\nПоследние призы:");
  assert.equal((await getActivePrize(pool, chatId))?.id, day.id);
  const hidden = await pool.query<{ deleted_at: Date | null }>(`SELECT deleted_at FROM prizes WHERE id = $1`, [cat.id]);
  assert.ok(hidden.rows[0]?.deleted_at);
  const board = await allTimeStats(pool, alex);
  assert.equal(board.kind, "text");
  if (board.kind === "text") {
    assert.match(board.text, /Топ-10 за всё время — Человек дня 🌟:/);
    assert.doesNotMatch(board.text, /alex/);
  }
  const total = await totalStats(pool, alex);
  if (total.kind === "text") assert.doesNotMatch(total.text, /alex/);
});

test("Человек дня without the star is a second prize", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  assert.equal(day.title, "Человек дня 🌟");
  assert.deepEqual(
    await prizeCommand(pool, alex, "Человек дня", "pickwinner_bot"),
    textReply("Активный приз: Человек дня"),
  );
  const stored = await pool.query<{ title: string; deleted_at: Date | null }>(
    `SELECT title, deleted_at FROM prizes WHERE id = $1`,
    [day.id],
  );
  assert.equal(stored.rows[0]?.title, "Человек дня 🌟");
  assert.equal(stored.rows[0]?.deleted_at, null);
  assert.equal((await listPrizes(pool, chatId)).some((prize) => prize.title === "Человек дня"), true);
});

test("the bot entering a group with no prize rows sends the tutorial and inserts nothing", async () => {
  const chatId = randomUUID();
  const welcome = [
    "Приз по умолчанию — «Человек дня 🌟».",
    "Создать другой приз: /prize",
    "Дальше: /reg, затем /play. Правила: /rules",
  ].join("\n");
  assert.deepEqual(await botEntered(pool, chatId), textReply(welcome));
  const count = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM prizes WHERE chat_id = $1`, [chatId]);
  assert.equal(count.rows[0]?.n, 0);
  assert.deepEqual(await register(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" }), textReply("Вы в игре."));
  assert.equal((await getActivePrize(pool, chatId))?.title, "Человек дня 🌟");
  assert.deepEqual(
    await register(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" }),
    textReply("Эй, ты уже в игре!"),
  );
});

test("a deleted prize row suppresses the tutorial and inserts nothing", async () => {
  const chatId = randomUUID();
  await register(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  await deletePrize(pool, chatId, day.id);
  assert.equal(await botEntered(pool, chatId), null);
  const count = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM prizes WHERE chat_id = $1`, [chatId]);
  assert.equal(count.rows[0]?.n, 1);
});
