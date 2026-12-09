import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Pool } from "pg";
import { closePool, createPool, deletePrize, getActivePrize, listPlayers, migrate } from "../src/db.js";
import { gameFacts } from "../src/facts.js";
import { allTimeStats, play, prizeCommand, register, sublimeStats, totalStats, yearStats } from "../src/game.js";
import type { MemberView } from "../src/members.js";
import { textReply } from "../src/reply.js";
import { allTimeHeader, formatBoard, sublimeHeader, sublimeNote, totalHeader, yearHeader } from "../src/stats.js";
import { testDatabaseUrl } from "./postgres.js";

let pool: Pool;

test.before(async () => {
  pool = createPool(await testDatabaseUrl());
  await migrate(pool);
});

test.after(async () => {
  if (pool) await closePool(pool);
});

const now = new Date("2026-11-24T12:00:00.000Z");

const stay = (username: string, firstName: string): MemberView => ({
  state: "in",
  username,
  firstName,
});

const lookup = async (userId: string) =>
  stay(userId === "1" ? "alex" : "sam", userId === "1" ? "Alex" : "Sam");

const draw = (index: number) => ({
  now,
  randomIndex: () => index,
  scriptIndex: () => 0,
  lookup,
});

test("the snapshot matches the four stat commands", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  assert.equal((await play(pool, alex, draw(0))).kind, "skit");
  assert.deepEqual(await prizeCommand(pool, alex, "Кот", "pickwinner_bot"), textReply("Активный приз: Кот"));
  assert.equal((await play(pool, sam, draw(1))).kind, "skit");

  const facts = await gameFacts(pool, alex, now);
  assert.equal(facts.date, "2026-11-24");
  assert.equal(facts.year, 2026);
  assert.equal(facts.activePrize, "Кот");
  assert.deepEqual(facts.prizes, ["Кот", "Человек дня 🌟"]);
  assert.equal(facts.registeredPlayers, 2);
  assert.deepEqual(facts.yearTop, [{ name: "sam", count: 1 }]);
  assert.deepEqual(facts.activePrizeAllTimeTop, [{ name: "sam", count: 1 }]);
  assert.deepEqual(facts.allPrizesTop, [
    { name: "alex", count: 1 },
    { name: "sam", count: 1 },
  ]);
  assert.deepEqual(facts.sublimeTop, []);
  assert.deepEqual(facts.sender, {
    name: "Alex",
    username: "alex",
    registered: true,
    winsForActivePrize: 0,
    winsTotal: 1,
  });

  const title = facts.activePrize;
  if (title === null) throw new Error("missing active prize");
  const year = await yearStats(pool, alex, now);
  const all = await allTimeStats(pool, alex);
  const total = await totalStats(pool, alex);
  const sublime = await sublimeStats(pool, alex);
  assert.equal(year.kind, "text");
  assert.equal(all.kind, "text");
  assert.equal(total.kind, "text");
  assert.equal(sublime.kind, "text");
  if (year.kind === "text") {
    assert.equal(formatBoard(yearHeader(title), facts.yearTop, facts.registeredPlayers), year.text);
  }
  if (all.kind === "text") {
    assert.equal(formatBoard(allTimeHeader(title), facts.activePrizeAllTimeTop, facts.registeredPlayers), all.text);
  }
  if (total.kind === "text") {
    assert.equal(formatBoard(totalHeader, facts.allPrizesTop, facts.registeredPlayers), total.text);
  }
  if (sublime.kind === "text") {
    assert.equal(
      `${formatBoard(sublimeHeader, facts.sublimeTop, facts.registeredPlayers)}\n\n${sublimeNote}`,
      sublime.text,
    );
  }
});

test("a group with no players has an empty snapshot", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const facts = await gameFacts(pool, alex, now);
  assert.deepEqual(facts, {
    date: "2026-11-24",
    year: 2026,
    activePrize: null,
    prizes: [],
    registeredPlayers: 0,
    sender: { name: "Alex", username: "alex", registered: false, winsForActivePrize: 0, winsTotal: 0 },
    yearTop: [],
    activePrizeAllTimeTop: [],
    allPrizesTop: [],
    sublimeTop: [],
    todayWinners: [],
  });
});

test("the snapshot does not revive a deleted prize or rewrite a profile", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  const prize = await getActivePrize(pool, chatId);
  if (!prize) throw new Error("missing prize");
  await deletePrize(pool, chatId, prize.id);
  await pool.query("UPDATE players SET username = 'stale' WHERE chat_id = $1 AND user_id = '1'", [chatId]);

  await gameFacts(pool, { ...alex, username: "fresh" }, now);

  assert.equal(await getActivePrize(pool, chatId), null);
  assert.equal((await listPlayers(pool, chatId))[0]?.username, "stale");
});

test("today's winners follow a draw and skip a deleted prize", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  const sam = { chatId, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, alex);
  await register(pool, sam);
  assert.equal((await play(pool, alex, draw(0))).kind, "skit");

  const before = await gameFacts(pool, alex, now);
  assert.deepEqual(before.todayWinners, [{ prize: "Человек дня 🌟", name: "alex" }]);

  const prize = await getActivePrize(pool, chatId);
  if (!prize) throw new Error("missing prize");
  await deletePrize(pool, chatId, prize.id);
  const after = await gameFacts(pool, alex, now);
  assert.deepEqual(after.todayWinners, []);

  const secondChat = randomUUID();
  const secondAlex = { chatId: secondChat, userId: "1", username: "alex", firstName: "Alex" };
  const secondSam = { chatId: secondChat, userId: "2", username: "sam", firstName: "Sam" };
  await register(pool, secondAlex);
  await register(pool, secondSam);
  assert.equal((await play(pool, secondAlex, draw(0))).kind, "skit");
  await prizeCommand(pool, secondAlex, "Кот", "pickwinner_bot");
  assert.equal((await play(pool, secondSam, draw(1))).kind, "skit");

  const two = await gameFacts(pool, secondAlex, now);
  assert.deepEqual(two.todayWinners, [
    { prize: "Кот", name: "sam" },
    { prize: "Человек дня 🌟", name: "alex" },
  ]);
});
