import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GrammyError } from "grammy";
import type { Pool } from "pg";
import { ru } from "../src/copy.js";
import { closePool, countWins, createPool, getActivePrize, listPrizes, migrate, registerPlayer, tryRecordWin } from "../src/db.js";
import { prizeApi, prizePage } from "../src/prize-screen.js";
import { prizeToken } from "../src/prize.js";
import { testDatabaseUrl } from "./postgres.js";

let pool: Pool;
const botToken = "123:abc";

test.before(async () => {
  pool = createPool(await testDatabaseUrl());
  await migrate(pool);
});

test.after(async () => {
  if (pool) await closePool(pool);
});

test("the screen rejects a bad signature and an unregistered user without writing", async () => {
  const chatId = `-${Date.now()}`;
  const logged: string[] = [];
  const original = console.error;
  console.error = (line?: unknown) => {
    logged.push(String(line));
  };
  try {
    const bad = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({
        initData: brokenInit(chatId, 5),
        create: true,
        query: "ZZZ-SECRET-PAYLOAD",
      }),
      sendAnnouncement: async () => {
        throw new Error("should not send");
      },
    });
    assert.deepEqual(bad, { ok: false, message: ru.checkFailed });
    await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
    const stranger = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({ initData: signedInit(chatId, 2), create: true, query: "Кот" }),
      sendAnnouncement: async () => {
        throw new Error("should not send");
      },
    });
    assert.deepEqual(stranger, { ok: false, message: ru.registerBeforePlay });
  } finally {
    console.error = original;
  }
  assert.deepEqual(await listPrizes(pool, chatId), []);
  assert.equal(logged.some((line) => line.includes("ZZZ-SECRET-PAYLOAD")), false);
  assert.equal(logged.some((line) => line.includes("bad init data")), true);
});

test("a registered player can create a prize and a failed post leaves it active", async () => {
  const chatId = `-${Date.now()}1`;
  await registerPlayer(pool, { chatId, userId: "5", username: "alex", firstName: "Alex" });
  const sent: string[] = [];
  const created = await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), create: true, query: "  Кот  " }),
    sendAnnouncement: async (_chatId, text) => {
      sent.push(text);
    },
  });
  assert.deepEqual(created, { ok: true, close: true });
  assert.deepEqual(sent, ["Активный приз: Кот"]);
  const description = "Bad Request: chat not found 123:abc";
  const logged: string[] = [];
  const original = console.error;
  console.error = (line?: unknown) => {
    logged.push(String(line));
  };
  let failed: unknown;
  try {
    failed = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({
        initData: signedInit(chatId, 5),
        prizeId: (await getActivePrize(pool, chatId))?.id,
      }),
      sendAnnouncement: async () => {
        throw new GrammyError(
          "Call to 'sendMessage' failed!",
          { ok: false, error_code: 400, description },
          "sendMessage",
          {},
        );
      },
    });
  } finally {
    console.error = original;
  }
  assert.deepEqual(failed, { ok: false, message: ru.telegramRejected });
  assert.equal(JSON.stringify(failed).includes(description), false);
  assert.equal(JSON.stringify(failed).includes(botToken), false);
  assert.equal((await getActivePrize(pool, chatId))?.title, "Кот");
  assert.match(logged[0] ?? "", /chat not found/);
});

test("typing Prize-1 offers Prize 1 and a create row", async () => {
  const chatId = `-${Date.now()}2`;
  await registerPlayer(pool, { chatId, userId: "5", username: "alex", firstName: "Alex" });
  await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), create: true, query: "Prize 1" }),
    sendAnnouncement: async () => {},
  });
  const listed = await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), query: "Prize-1" }),
    sendAnnouncement: async () => {
      throw new Error("list should not send");
    },
  });
  assert.equal(listed.ok, true);
  if (listed.ok && listed.close === false) {
    assert.equal(listed.currentLine, "Сейчас: Prize 1");
    assert.deepEqual(listed.rows.map((row) => row.title), ["Prize 1"]);
    assert.equal(listed.createLabel, "Создать «Prize-1»");
  }
});

test("a title that is too long keeps the current prize on screen", async () => {
  const chatId = `-${Date.now()}3`;
  await registerPlayer(pool, { chatId, userId: "5", username: "alex", firstName: "Alex" });
  await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), create: true, query: "Кот" }),
    sendAnnouncement: async () => {},
  });
  const refused = await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), create: true, query: "я".repeat(81) }),
    sendAnnouncement: async () => {
      throw new Error("a long title should not send");
    },
  });
  assert.equal(refused.ok, true);
  if (refused.ok && refused.close === false) {
    assert.equal(refused.notice, ru.prizeTooLong);
    assert.equal(refused.currentLine, "Сейчас: Кот");
    assert.deepEqual(refused.rows, []);
    assert.equal(refused.createLabel, null);
  }
});

test("the prize page lists saved prizes and a blue create row under the current prize", () => {
  const page = prizePage(false);
  assert.match(page, /id="current"/);
  assert.match(page, /currentLine/);
  assert.match(page, /уже есть/);
  assert.match(page, /новый/);
  assert.match(page, /row create/);
  assert.match(page, /#007aff/);
  assert.match(page, /className = "line"/);
  assert.match(page, /white-space: normal/);
});

test("the prize page follows the Telegram light or dark theme", () => {
  const page = prizePage(false);
  const head = page.slice(0, page.indexOf("<body>"));
  const body = page.slice(page.indexOf("<body>"));
  assert.ok(head.includes("telegram-web-app.js"));
  assert.ok(head.indexOf("telegram-web-app.js") < head.indexOf("colorScheme"));
  assert.match(head, /colorScheme === "dark"/);
  assert.match(head, /themeChanged/);
  assert.match(head, /setHeaderColor/);
  assert.match(head, /setBackgroundColor/);
  assert.match(head, /setBottomBarColor/);
  assert.match(head, /#ffffff/);
  assert.match(head, /#000000/);
  assert.match(head, /#8e8e93/);
  assert.match(head, /#f2f2f7/);
  assert.match(head, /#e5e5ea/);
  assert.match(head, /#007aff/);
  assert.match(head, /#1c1c1e/);
  assert.match(head, /#2c2c2e/);
  assert.match(head, /#38383a/);
  assert.match(head, /#0a84ff/);
  assert.equal(body.includes("setHeaderColor"), false);
  assert.equal(body.includes("setBackgroundColor"), false);
  assert.equal(body.includes("setBottomBarColor"), false);
  assert.match(prizePage(true), /#1c1c1e/);
});

test("a registered player can delete a prize and the wins stay stored", async () => {
  const chatId = `-${Date.now()}4`;
  await registerPlayer(pool, { chatId, userId: "5", username: "alex", firstName: "Alex" });
  await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), create: true, query: "Кот" }),
    sendAnnouncement: async () => {},
  });
  const prize = await getActivePrize(pool, chatId);
  if (!prize) throw new Error("missing prize");
  assert.equal(await tryRecordWin(pool, chatId, prize.id, "2026-11-24", "5"), "recorded");
  const sent: string[] = [];
  const logged: string[] = [];
  const original = console.error;
  console.error = (line?: unknown) => {
    logged.push(String(line));
  };
  const listInit = signedInit(chatId, 5, `all-${prizeToken(chatId)}`);
  try {
    const stranger = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({ initData: signedInit(chatId, 2, `all-${prizeToken(chatId)}`), deleteId: prize.id }),
      sendAnnouncement: async () => {
        throw new Error("should not send");
      },
    });
    assert.deepEqual(stranger, { ok: false, message: ru.registerBeforePlay });
    assert.equal((await listPrizes(pool, chatId)).length, 1);

    const foreign = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({ initData: listInit, deleteId: randomUUID() }),
      sendAnnouncement: async () => {
        throw new Error("should not send");
      },
    });
    assert.deepEqual(foreign, { ok: false, message: ru.prizeUnavailable });

    const deleted = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({ initData: listInit, deleteId: prize.id }),
      sendAnnouncement: async (_chatId, text) => {
        sent.push(text);
      },
    });
    assert.deepEqual(sent, ["Приз удалён: Кот"]);
    assert.equal(deleted.ok, true);
    if (deleted.ok && deleted.close === false) {
      assert.deepEqual(deleted.rows, []);
      assert.equal(deleted.createLabel, null);
      assert.equal(deleted.currentLine, null);
    }
    const stored = await pool.query<{ deleted_at: Date | null; n: number }>(
      `SELECT deleted_at, (SELECT COUNT(*)::int FROM picks WHERE prize_id = $1) AS n FROM prizes WHERE id = $1`,
      [prize.id],
    );
    assert.ok(stored.rows[0]?.deleted_at);
    assert.equal(stored.rows[0]?.n, 1);
    assert.equal((await countWins(pool, chatId)).size, 0);

    const again = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({ initData: listInit, deleteId: prize.id }),
      sendAnnouncement: async (_chatId, text) => {
        sent.push(text);
      },
    });
    assert.deepEqual(again, { ok: false, message: ru.prizeUnavailable });
    assert.deepEqual(sent, ["Приз удалён: Кот"]);
  } finally {
    console.error = original;
  }
  assert.equal(logged.some((line) => line.includes(chatId) && line.includes(prize.id)), true);
});

test("a rejected delete announcement leaves the prize deleted", async () => {
  const chatId = `-${Date.now()}5`;
  await registerPlayer(pool, { chatId, userId: "5", username: "alex", firstName: "Alex" });
  await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), create: true, query: "Кот" }),
    sendAnnouncement: async () => {},
  });
  const prize = await getActivePrize(pool, chatId);
  if (!prize) throw new Error("missing prize");
  const description = "Bad Request: chat not found 123:abc";
  const original = console.error;
  console.error = () => {};
  let failed: unknown;
  try {
    failed = await prizeApi({
      pool,
      maintenance: false,
      botToken,
      databaseUrl: "postgres://localhost/pickwinner_test",
      rawBody: JSON.stringify({ initData: signedInit(chatId, 5), deleteId: prize.id }),
      sendAnnouncement: async () => {
        throw new GrammyError("Call to 'sendMessage' failed!", { ok: false, error_code: 400, description }, "sendMessage", {});
      },
    });
  } finally {
    console.error = original;
  }
  assert.deepEqual(failed, { ok: false, message: ru.telegramRejected });
  const stored = await pool.query<{ deleted_at: Date | null }>(`SELECT deleted_at FROM prizes WHERE id = $1`, [prize.id]);
  assert.ok(stored.rows[0]?.deleted_at);
});

test("an exact deleted title is offered alone and a partial search skips it", async () => {
  const chatId = `-${Date.now()}6`;
  await registerPlayer(pool, { chatId, userId: "5", username: "alex", firstName: "Alex" });
  await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), create: true, query: "Prize 1" }),
    sendAnnouncement: async () => {},
  });
  const prize = await getActivePrize(pool, chatId);
  if (!prize) throw new Error("missing prize");
  await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), deleteId: prize.id }),
    sendAnnouncement: async () => {},
  });
  const exact = await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), query: "  prize   1 " }),
    sendAnnouncement: async () => {
      throw new Error("search should not send");
    },
  });
  assert.equal(exact.ok, true);
  if (exact.ok && exact.close === false) {
    assert.deepEqual(exact.rows, [{ id: prize.id, title: "Prize 1", plain: true }]);
    assert.equal(exact.createLabel, null);
  }
  const partial = await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), query: "pri" }),
    sendAnnouncement: async () => {
      throw new Error("search should not send");
    },
  });
  assert.equal(partial.ok, true);
  if (partial.ok && partial.close === false) {
    assert.deepEqual(partial.rows, []);
    assert.equal(partial.createLabel, "Создать «pri»");
  }
  const sent: string[] = [];
  const restored = await prizeApi({
    pool,
    maintenance: false,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit(chatId, 5), prizeId: prize.id }),
    sendAnnouncement: async (_chatId, text) => {
      sent.push(text);
    },
  });
  assert.deepEqual(restored, { ok: true, close: true });
  assert.deepEqual(sent, ["Активный приз: Prize 1"]);
  assert.equal((await getActivePrize(pool, chatId))?.id, prize.id);
});

test("the list page names every live prize and confirms a delete without sending Назад", () => {
  const page = prizePage(false);
  const icon = readFileSync("docs/superpowers/specs/assets/trash-ff3b30.png").toString("base64");
  assert.match(page, /Все призы/);
  assert.match(page, /Удалить приз «/);
  assert.match(page, /Этот приз будет также удалён из статистики\./);
  assert.match(page, /Назад/);
  assert.match(page, /#ff3b30/);
  assert.match(page, /color: #ffffff/);
  assert.match(page, /\.back \{ background: var\(--field\)/);
  assert.match(page, /22px/);
  assert.ok(page.includes(icon));
  assert.match(page, /indexOf\("all-"\)/);
  const backHandler = page.slice(page.indexOf('"#back"'), page.indexOf('"#confirm"'));
  assert.match(backHandler, /classList\.remove\("open"\)/);
  assert.equal(backHandler.includes("fetch("), false);
  assert.match(page, /<input id="q"/);
});

test("maintenance writes nothing and shows the maintenance text", async () => {
  let calls = 0;
  const idle = {
    query: async () => {
      calls += 1;
      throw new Error("db");
    },
    connect: async () => {
      calls += 1;
      throw new Error("db");
    },
  } as unknown as Pool;
  const body = await prizeApi({
    pool: idle,
    maintenance: true,
    botToken,
    databaseUrl: "postgres://localhost/pickwinner_test",
    rawBody: JSON.stringify({ initData: signedInit("-100780", 5), deleteId: "prize-1" }),
    sendAnnouncement: async () => {
      throw new Error("should not send");
    },
  });
  assert.equal(calls, 0);
  assert.equal(body.ok, false);
  if (!body.ok) assert.match(body.message, /Прямо сейчас вносятся изменения/);
  assert.match(prizePage(true), /Прямо сейчас вносятся изменения/);
  assert.match(prizePage(false), /<input id="q"/);
});

function signedInit(chatId: string, userId: number, startParam = prizeToken(chatId)): string {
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

function brokenInit(chatId: string, userId: number): string {
  const params = new URLSearchParams(signedInit(chatId, userId));
  params.set("hash", "ab".repeat(32));
  return params.toString();
}
