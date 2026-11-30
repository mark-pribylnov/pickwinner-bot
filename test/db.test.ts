import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Pool } from "pg";
import {
  activatePrize,
  activateTitle,
  closePool,
  countWins,
  createPool,
  deletePrize,
  ensureActivePrize,
  ensureNewGroupPrize,
  findPrizeByKey,
  getActivePrize,
  getPick,
  importTotals,
  listPlayers,
  listPrizes,
  migrate,
  migrateChat,
  reviveDefaultPrize,
  registerPlayer,
  setRegistered,
  tryRecordWin,
  updateProfile,
} from "../src/db.js";
import { testDatabaseUrl } from "./postgres.js";

let pool: Pool;

test.before(async () => {
  const url = await testDatabaseUrl();
  const database = new URL(url).pathname;
  if (!database.endsWith("/pickwinner_test")) {
    throw new Error("TEST_DATABASE_URL must use the pickwinner_test database");
  }
  pool = createPool(url);
  await migrate(pool);
});

test.after(async () => {
  await closePool(pool);
});

test("register creates a player at score 0", async () => {
  const chatId = randomUUID();
  const result = await registerPlayer(pool, {
    chatId,
    userId: "1",
    username: "alex",
    firstName: "Alex",
  });
  assert.equal(result, "created");
  const [player] = await listPlayers(pool, chatId);
  assert.deepEqual(player, {
    chatId,
    userId: "1",
    username: "alex",
    firstName: "Alex",
    score: 0,
    registered: true,
    importedAllTime: 0,
    importedYear: 0,
    importedForYear: null,
  });
});

test("registering again keeps the score and replaces the username", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  await pool.query("UPDATE players SET score = 4 WHERE chat_id = $1 AND user_id = $2", [chatId, "1"]);
  const result = await registerPlayer(pool, {
    chatId,
    userId: "1",
    username: "alexander",
    firstName: "Alexander",
  });
  assert.equal(result, "already");
  const [player] = await listPlayers(pool, chatId);
  assert.equal(player?.score, 4);
  assert.equal(player?.username, "alexander");
  assert.equal(player?.registered, true);
});

test("register after leaving keeps the score", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "sam", firstName: "Sam" });
  await pool.query("UPDATE players SET score = 4 WHERE chat_id = $1 AND user_id = $2", [chatId, "1"]);
  await setRegistered(pool, chatId, "1", false);
  const result = await registerPlayer(pool, {
    chatId,
    userId: "1",
    username: "samuel",
    firstName: "Samuel",
  });
  assert.equal(result, "reregistered");
  const [player] = await listPlayers(pool, chatId);
  assert.equal(player?.score, 4);
  assert.equal(player?.username, "samuel");
  assert.equal(player?.registered, true);
});

test("updateProfile does not insert a missing player", async () => {
  const chatId = randomUUID();
  await updateProfile(pool, { chatId, userId: "9", username: "nope", firstName: "Nope" });
  assert.deepEqual(await listPlayers(pool, chatId), []);
});

test("a win is stored once per prize per date and does not change the score", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const first = (await ensureActivePrize(pool, chatId)).id;
  const second = await activateTitle(pool, chatId, "Кот");
  if (!second.ok) throw new Error("prize was not created");
  assert.equal(await tryRecordWin(pool, chatId, first, "2026-11-24", "1"), "recorded");
  assert.deepEqual(await getPick(pool, chatId, first, "2026-11-24"), { userId: "1" });
  assert.equal(await tryRecordWin(pool, chatId, second.id, "2026-11-24", "1"), "recorded");
  assert.equal(await tryRecordWin(pool, chatId, first, "2026-11-24", "1"), "conflict");
  assert.equal((await listPlayers(pool, chatId))[0]?.score, 0);
  const wins = await countWins(pool, chatId);
  assert.equal(wins.get("1"), 2);
});

test("two simultaneous wins for one prize produce one row", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const prize = (await ensureActivePrize(pool, chatId)).id;
  const results = await Promise.all([
    tryRecordWin(pool, chatId, prize, "2026-11-24", "1"),
    tryRecordWin(pool, chatId, prize, "2026-11-24", "1"),
  ]);
  results.sort();
  assert.deepEqual(results, ["conflict", "recorded"]);
  assert.equal((await listPlayers(pool, chatId))[0]?.score, 0);
  assert.equal((await countWins(pool, chatId, { prizeId: prize })).get("1"), 1);
});

test("a supergroup upgrade keeps scores and the day's pick", async () => {
  const fromChat = randomUUID();
  const toChat = randomUUID();
  await registerPlayer(pool, { chatId: fromChat, userId: "1", username: "alex", firstName: "Alex" });
  await registerPlayer(pool, { chatId: fromChat, userId: "2", username: "sam", firstName: "Sam" });
  await registerPlayer(pool, { chatId: toChat, userId: "1", username: "", firstName: "Alex" });
  await pool.query("UPDATE players SET score = 4 WHERE chat_id = $1 AND user_id = '1'", [fromChat]);
  const fromPrize = (await ensureActivePrize(pool, fromChat)).id;
  const toPrize = (await ensureActivePrize(pool, toChat)).id;
  assert.equal(await tryRecordWin(pool, fromChat, fromPrize, "2026-11-24", "1"), "recorded");
  assert.equal(await tryRecordWin(pool, toChat, toPrize, "2026-11-24", "1"), "recorded");

  await migrateChat(pool, fromChat, toChat);

  assert.deepEqual(await listPlayers(pool, fromChat), []);
  const moved = new Map((await listPlayers(pool, toChat)).map((player) => [player.userId, player]));
  assert.equal(moved.size, 2);
  assert.equal(moved.get("1")?.score, 4);
  assert.equal(moved.get("1")?.username, "alex");
  assert.equal(moved.get("1")?.registered, true);
  assert.equal(moved.get("2")?.username, "sam");
  const active = await getActivePrize(pool, toChat);
  if (!active) throw new Error("missing prize");
  assert.deepEqual(await getPick(pool, toChat, active.id, "2026-11-24"), { userId: "1" });
  const left = await pool.query(`SELECT COUNT(*)::int AS n FROM picks WHERE chat_id = $1`, [fromChat]);
  assert.equal(left.rows[0]?.n, 0);
  assert.deepEqual(await listPrizes(pool, fromChat), []);
});

test("groups do not share picks or scores", async () => {
  const first = randomUUID();
  const second = randomUUID();
  await registerPlayer(pool, { chatId: first, userId: "1", username: "alex", firstName: "Alex" });
  await registerPlayer(pool, { chatId: second, userId: "1", username: "alex", firstName: "Alex" });
  const prize = (await ensureActivePrize(pool, first)).id;
  await tryRecordWin(pool, first, prize, "2026-11-24", "1");
  const other = (await ensureActivePrize(pool, second)).id;
  assert.equal(await getPick(pool, second, other, "2026-11-24"), null);
  assert.equal((await listPlayers(pool, second))[0]?.score, 0);
  assert.equal((await listPlayers(pool, first))[0]?.score, 0);
  assert.deepEqual(await getPick(pool, first, prize, "2026-11-24"), { userId: "1" });
});

test("import writes totals once and does not reset score", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "7", username: "old", firstName: "Old", });
  await pool.query(
    "UPDATE players SET score = 4, registered = false WHERE chat_id = $1 AND user_id = '7'",
    [chatId],
  );
  const history = {
    chatId,
    year: 2026,
    players: [
      { userId: "7", username: "mark_pribylnov", firstName: "Mark", allTime: 146, yearCount: 36 },
      { userId: "8", username: "davidovich_sales", firstName: "Vlad", allTime: 161, yearCount: 35 },
    ],
  };
  await importTotals(pool, history);
  await importTotals(pool, history);
  const players = new Map((await listPlayers(pool, chatId)).map((player) => [player.userId, player]));
  assert.equal(players.get("7")?.score, 4);
  assert.equal(players.get("7")?.registered, false);
  assert.equal(players.get("7")?.importedAllTime, 146);
  assert.equal(players.get("7")?.importedYear, 36);
  assert.equal(players.get("7")?.importedForYear, 2026);
  assert.equal(players.get("7")?.username, "mark_pribylnov");
  assert.equal(players.get("8")?.score, 0);
  assert.equal(players.get("8")?.registered, true);
  assert.equal(players.get("8")?.importedAllTime, 161);
});

test("pick counts group by user for one year prefix", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "a", firstName: "A" });
  await registerPlayer(pool, { chatId, userId: "2", username: "b", firstName: "B" });
  const prize = (await ensureActivePrize(pool, chatId)).id;
  await tryRecordWin(pool, chatId, prize, "2026-11-24", "1");
  await tryRecordWin(pool, chatId, prize, "2027-01-02", "2");
  const year = await countWins(pool, chatId, { year: 2026 });
  assert.equal(year.get("1"), 1);
  assert.equal(year.get("2"), undefined);
});

test("import keeps an existing name when the incoming name is empty", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "7", username: "mark", firstName: "Mark" });
  await importTotals(pool, {
    chatId,
    year: 2026,
    players: [{ userId: "7", username: "", firstName: "", allTime: 5, yearCount: 2 }],
  });
  const player = (await listPlayers(pool, chatId))[0];
  assert.equal(player?.username, "mark");
  assert.equal(player?.firstName, "Mark");
  assert.equal(player?.importedAllTime, 5);
});

test("a failed import writes no rows", async () => {
  const chatId = randomUUID();
  await assert.rejects(
    importTotals(pool, {
      chatId,
      year: 2026,
      players: [
        { userId: "1", username: "a", firstName: "A", allTime: 1, yearCount: 1 },
        { userId: "2", username: "b", firstName: "B", allTime: Number.NaN, yearCount: 1 },
      ],
    }),
  );
  assert.deepEqual(await listPlayers(pool, chatId), []);
});

test("a chat upgrade keeps the greater imported all-time total", async () => {
  const fromChat = randomUUID();
  const toChat = randomUUID();
  await registerPlayer(pool, { chatId: fromChat, userId: "1", username: "a", firstName: "A" });
  await registerPlayer(pool, { chatId: toChat, userId: "1", username: "a", firstName: "A" });
  await registerPlayer(pool, { chatId: fromChat, userId: "2", username: "b", firstName: "B" });
  await registerPlayer(pool, { chatId: toChat, userId: "2", username: "b", firstName: "B" });
  await pool.query("UPDATE players SET imported_all_time = 146 WHERE chat_id = $1 AND user_id = '1'", [fromChat]);
  await pool.query("UPDATE players SET imported_all_time = 100 WHERE chat_id = $1 AND user_id = '1'", [toChat]);
  await pool.query("UPDATE players SET imported_all_time = 10 WHERE chat_id = $1 AND user_id = '2'", [fromChat]);
  await pool.query("UPDATE players SET imported_all_time = 50 WHERE chat_id = $1 AND user_id = '2'", [toChat]);

  await migrateChat(pool, fromChat, toChat);

  const moved = new Map((await listPlayers(pool, toChat)).map((player) => [player.userId, player]));
  assert.equal(moved.get("1")?.importedAllTime, 146);
  assert.equal(moved.get("2")?.importedAllTime, 50);
});

test("existing wins migrate onto Пидор дня", async () => {
  const wins = randomUUID();
  const playersOnly = randomUUID();
  try {
    await pool.query(`ALTER TABLE picks DROP CONSTRAINT IF EXISTS picks_prize_fkey`);
    await pool.query(`ALTER TABLE picks DROP CONSTRAINT IF EXISTS picks_pkey`);
    await pool.query(`ALTER TABLE picks ALTER COLUMN prize_id DROP NOT NULL`);
    await pool.query(
      `INSERT INTO players (chat_id, user_id, username, first_name) VALUES ($1, '1', 'alex', 'Alex')`,
      [playersOnly],
    );
    await pool.query(
      `INSERT INTO picks (chat_id, utc_date, user_id, prize_id)
       VALUES ($1, '2026-01-01', '1', NULL), ($1, '2026-01-02', '1', NULL)`,
      [wins],
    );
    await migrate(pool);
    const prize = await getActivePrize(pool, wins);
    assert.equal(prize?.title, "Пидор дня");
    if (!prize) throw new Error("missing prize");
    assert.equal((await countWins(pool, wins, { prizeId: prize.id })).get("1"), 2);
    assert.equal((await getActivePrize(pool, playersOnly))?.title, "Пидор дня");
    assert.equal((await countWins(pool, playersOnly)).size, 0);
  } finally {
    await migrate(pool);
  }
});

test("a group id change moves prizes and wins with the players", async () => {
  const fromChat = randomUUID();
  const toChat = randomUUID();
  await registerPlayer(pool, { chatId: fromChat, userId: "1", username: "alex", firstName: "Alex" });
  await registerPlayer(pool, { chatId: fromChat, userId: "2", username: "sam", firstName: "Sam" });
  const day = await ensureActivePrize(pool, fromChat);
  const extra = await activateTitle(pool, fromChat, "Кот");
  if (!extra.ok) throw new Error("prize was not created");
  await tryRecordWin(pool, fromChat, day.id, "2026-11-24", "1");
  await tryRecordWin(pool, fromChat, extra.id, "2026-11-24", "2");

  await migrateChat(pool, fromChat, toChat);

  assert.deepEqual(await listPrizes(pool, fromChat), []);
  assert.deepEqual((await listPrizes(pool, toChat)).map((prize) => prize.title).sort(), ["Кот", "Человек дня 🌟"]);
  assert.equal((await getActivePrize(pool, toChat))?.id, extra.id);
  assert.equal((await getPick(pool, toChat, day.id, "2026-11-24"))?.userId, "1");
  assert.equal((await getPick(pool, toChat, extra.id, "2026-11-24"))?.userId, "2");
  assert.equal((await listPlayers(pool, toChat)).length, 2);
  assert.deepEqual(await listPlayers(pool, fromChat), []);
});

test("two creates of the same match key leave one active prize", async () => {
  const chatId = randomUUID();
  const [left, right] = await Promise.all([
    activateTitle(pool, chatId, "  Prize   1 "),
    activateTitle(pool, chatId, "prize 1"),
  ]);
  if (!left.ok || !right.ok) throw new Error("create failed");
  assert.equal(left.id, right.id);
  assert.equal((await listPrizes(pool, chatId)).length, 1);
  assert.equal((await getActivePrize(pool, chatId))?.id, left.id);
});

test("migrate adds deleted_at on prizes", async () => {
  const column = await pool.query<{ data_type: string; is_nullable: string }>(
    `SELECT data_type, is_nullable FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'prizes' AND column_name = 'deleted_at'`,
  );
  assert.equal(column.rows[0]?.data_type, "timestamp with time zone");
  assert.equal(column.rows[0]?.is_nullable, "YES");
});

test("deleting a prize keeps the row and its wins and the counts skip them until restore", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const prize = await ensureActivePrize(pool, chatId);
  assert.equal(await tryRecordWin(pool, chatId, prize.id, "2026-11-24", "1"), "recorded");
  const before = await pool.query<{ last_used_at: Date }>(`SELECT last_used_at FROM prizes WHERE id = $1`, [prize.id]);

  assert.deepEqual(await deletePrize(pool, chatId, prize.id), { status: "deleted", title: "Человек дня 🌟" });

  const stored = await pool.query<{ deleted_at: Date | null; last_used_at: Date; n: number }>(
    `SELECT deleted_at, last_used_at, (SELECT COUNT(*)::int FROM picks WHERE prize_id = $1) AS n FROM prizes WHERE id = $1`,
    [prize.id],
  );
  assert.ok(stored.rows[0]?.deleted_at);
  assert.equal(stored.rows[0]?.last_used_at.toISOString(), before.rows[0]?.last_used_at.toISOString());
  assert.equal(stored.rows[0]?.n, 1);
  assert.equal(await getActivePrize(pool, chatId), null);
  assert.deepEqual(await listPrizes(pool, chatId), []);
  assert.equal((await countWins(pool, chatId)).size, 0);
  assert.equal((await countWins(pool, chatId, { prizeId: prize.id })).size, 0);
  assert.deepEqual(await getPick(pool, chatId, prize.id, "2026-11-24"), { userId: "1" });

  assert.deepEqual(await deletePrize(pool, chatId, prize.id), { status: "missing" });
  assert.deepEqual(await deletePrize(pool, randomUUID(), prize.id), { status: "missing" });
  const still = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM prizes WHERE id = $1`, [prize.id]);
  assert.equal(still.rows[0]?.n, 1);

  const restored = await activateTitle(pool, chatId, "  человек   дня 🌟 ");
  if (!restored.ok) throw new Error("restore failed");
  assert.equal(restored.id, prize.id);
  assert.equal(restored.title, "Человек дня 🌟");
  assert.equal((await countWins(pool, chatId)).get("1"), 1);
  assert.equal((await getActivePrize(pool, chatId))?.id, prize.id);
  const found = await findPrizeByKey(pool, chatId, "человек дня 🌟");
  assert.deepEqual(found, { id: prize.id, title: "Человек дня 🌟", deleted: false });
});

test("deleting a prize that is not active leaves the active prize", async () => {
  const chatId = randomUUID();
  const day = await ensureActivePrize(pool, chatId);
  const cat = await activateTitle(pool, chatId, "Кот");
  if (!cat.ok) throw new Error("prize was not created");
  assert.deepEqual(await deletePrize(pool, chatId, day.id), { status: "deleted", title: "Человек дня 🌟" });
  assert.equal((await getActivePrize(pool, chatId))?.id, cat.id);
  assert.deepEqual((await listPrizes(pool, chatId)).map((prize) => prize.title), ["Кот"]);
});

test("a new group gets one default prize and a later call does not clear deleted_at", async () => {
  const chatId = randomUUID();
  await ensureNewGroupPrize(pool, chatId);
  const first = await getActivePrize(pool, chatId);
  if (!first) throw new Error("missing prize");
  assert.equal(first.title, "Человек дня 🌟");
  await ensureNewGroupPrize(pool, chatId);
  assert.equal((await listPrizes(pool, chatId)).length, 1);
  await deletePrize(pool, chatId, first.id);
  await ensureNewGroupPrize(pool, chatId);
  assert.equal(await getActivePrize(pool, chatId), null);
  const row = await pool.query<{ deleted_at: Date | null }>(`SELECT deleted_at FROM prizes WHERE id = $1`, [first.id]);
  assert.ok(row.rows[0]?.deleted_at);
});

test("reviving brings back the same default prize and leaves another title deleted", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const day = await ensureActivePrize(pool, chatId);
  const cat = await activateTitle(pool, chatId, "Кот");
  if (!cat.ok) throw new Error("prize was not created");
  assert.equal(await tryRecordWin(pool, chatId, day.id, "2026-11-24", "1"), "recorded");
  const before = await pool.query<{ last_used_at: Date }>(`SELECT last_used_at FROM prizes WHERE id = $1`, [day.id]);
  await deletePrize(pool, chatId, day.id);
  await deletePrize(pool, chatId, cat.id);
  assert.equal((await countWins(pool, chatId)).size, 0);

  await reviveDefaultPrize(pool, chatId);

  assert.equal((await getActivePrize(pool, chatId))?.id, day.id);
  assert.deepEqual((await listPrizes(pool, chatId)).map((prize) => prize.title), ["Человек дня 🌟"]);
  assert.equal((await countWins(pool, chatId)).get("1"), 1);
  const after = await pool.query<{ last_used_at: Date }>(`SELECT last_used_at FROM prizes WHERE id = $1`, [day.id]);
  assert.equal(after.rows[0]?.last_used_at.toISOString(), before.rows[0]?.last_used_at.toISOString());
  const hidden = await findPrizeByKey(pool, chatId, "кот");
  assert.equal(hidden?.deleted, true);
  assert.equal(hidden?.id, cat.id);

  await deletePrize(pool, chatId, day.id);
  await activateTitle(pool, chatId, "Кот");
  await reviveDefaultPrize(pool, chatId);
  assert.equal((await getActivePrize(pool, chatId))?.title, "Кот");
  assert.equal((await findPrizeByKey(pool, chatId, "человек дня 🌟"))?.deleted, true);
});

test("activatePrize restores a deleted prize from this group", async () => {
  const chatId = randomUUID();
  const day = await ensureActivePrize(pool, chatId);
  await activateTitle(pool, chatId, "Кот");
  await deletePrize(pool, chatId, day.id);
  assert.deepEqual(await activatePrize(pool, chatId, day.id), { status: "active", title: "Человек дня 🌟" });
  assert.equal((await getActivePrize(pool, chatId))?.id, day.id);
  assert.equal((await findPrizeByKey(pool, chatId, "человек дня 🌟"))?.deleted, false);
});

test("a group id change moves deleted_at with the prize", async () => {
  const fromChat = randomUUID();
  const toChat = randomUUID();
  const prize = await ensureActivePrize(pool, fromChat);
  await deletePrize(pool, fromChat, prize.id);
  await migrateChat(pool, fromChat, toChat);
  const moved = await pool.query<{ chat_id: string; deleted_at: Date | null }>(
    `SELECT chat_id, deleted_at FROM prizes WHERE id = $1`,
    [prize.id],
  );
  assert.equal(moved.rows[0]?.chat_id, toChat);
  assert.ok(moved.rows[0]?.deleted_at);
  assert.deepEqual(await listPrizes(pool, toChat), []);
  assert.deepEqual(await listPrizes(pool, fromChat), []);
});

test("startup does not insert Человек дня 🌟 into a group that already has Пидор дня", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const saved = await activateTitle(pool, chatId, "Пидор дня");
  if (!saved.ok) throw new Error("create failed");
  const before = await pool.query<{ title: string; match_key: string }>(
    `SELECT title, match_key FROM prizes WHERE chat_id = $1 ORDER BY title`,
    [chatId],
  );

  await migrate(pool);

  const after = await pool.query<{ title: string; match_key: string }>(
    `SELECT title, match_key FROM prizes WHERE chat_id = $1 ORDER BY title`,
    [chatId],
  );
  assert.deepEqual(after.rows, before.rows);
  assert.deepEqual(after.rows, [{ title: "Пидор дня", match_key: "пидор дня" }]);
  assert.equal((await getActivePrize(pool, chatId))?.id, saved.id);
});

test("startup does not add Пидор дня to a group that already has a prize", async () => {
  const starred = randomUUID();
  const cat = randomUUID();
  await registerPlayer(pool, { chatId: starred, userId: "1", username: "alex", firstName: "Alex" });
  await registerPlayer(pool, { chatId: cat, userId: "1", username: "alex", firstName: "Alex" });
  const star = await activateTitle(pool, starred, "Человек дня 🌟");
  const kitty = await activateTitle(pool, cat, "Кот");
  if (!star.ok || !kitty.ok) throw new Error("create failed");

  await migrate(pool);

  const starTitles = await pool.query<{ title: string }>(
    `SELECT title FROM prizes WHERE chat_id = $1 ORDER BY title`,
    [starred],
  );
  const catTitles = await pool.query<{ title: string }>(
    `SELECT title FROM prizes WHERE chat_id = $1 ORDER BY title`,
    [cat],
  );
  assert.deepEqual(starTitles.rows.map((row) => row.title), ["Человек дня 🌟"]);
  assert.deepEqual(catTitles.rows.map((row) => row.title), ["Кот"]);
  assert.equal((await getActivePrize(pool, starred))?.id, star.id);
  assert.equal((await getActivePrize(pool, cat))?.id, kitty.id);
});

test("reviving after Пидор дня was the last prize inserts Человек дня 🌟 and leaves Пидор дня deleted", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const old = await activateTitle(pool, chatId, "Пидор дня");
  if (!old.ok) throw new Error("create failed");
  assert.equal(await tryRecordWin(pool, chatId, old.id, "2026-11-24", "1"), "recorded");
  await deletePrize(pool, chatId, old.id);

  await reviveDefaultPrize(pool, chatId);

  const active = await getActivePrize(pool, chatId);
  if (!active) throw new Error("missing prize");
  assert.equal(active.title, "Человек дня 🌟");
  assert.notEqual(active.id, old.id);
  assert.equal((await countWins(pool, chatId, { prizeId: active.id })).size, 0);
  const hidden = await findPrizeByKey(pool, chatId, "пидор дня");
  assert.equal(hidden?.id, old.id);
  assert.equal(hidden?.deleted, true);
  assert.equal((await countWins(pool, chatId)).size, 0);
});
