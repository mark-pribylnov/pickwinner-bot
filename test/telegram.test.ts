import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { commandMenu, createBot, memberViewFromStatus, moveChat, telegramId } from "../src/telegram.js";

test("member status maps to in, out, or unknown", () => {
  assert.equal(memberViewFromStatus("left", {}).state, "out");
  assert.equal(memberViewFromStatus("kicked", { username: "sam" }).state, "out");
  assert.deepEqual(memberViewFromStatus("restricted", { first_name: "Alex" }), {
    state: "in",
    username: "",
    firstName: "Alex",
  });
  for (const status of ["creator", "administrator", "member"]) {
    assert.equal(memberViewFromStatus(status, {}).state, "in");
  }
  assert.equal(memberViewFromStatus("something-else", {}).state, "unknown");
  assert.equal(memberViewFromStatus("restricted", {}, { isMember: false }).state, "out");
  assert.equal(memberViewFromStatus("restricted", {}, { isMember: true }).state, "in");
});

test("telegram ids stay exact safe integers", () => {
  assert.equal(telegramId("42"), 42);
  assert.equal(telegramId("-1001234567890"), -1001234567890);
  assert.equal(telegramId("9007199254740993"), null);
  assert.equal(telegramId("01"), null);
  assert.equal(telegramId("nope"), null);
});

test("a maintenance-mode migration does not call the database", async () => {
  const pool = {
    connect: async () => {
      assert.fail("database should not be called");
    },
    query: async () => {
      assert.fail("database should not be called");
    },
  } as unknown as Pool;
  await moveChat(true, pool, 1, 2);
});

test("the command menu lists the game commands", () => {
  assert.deepEqual(commandMenu, [
    { command: "play", description: "Запустить розыгрыш" },
    { command: "reg", description: "Зарегистрироваться" },
    { command: "prize", description: "Сменить приз" },
    { command: "stats", description: "Топ приза за текущий год" },
    { command: "all", description: "Топ приза за всё время" },
    { command: "total", description: "Топ по всем призам" },
    { command: "old", description: "Старый топ из Sublime Bot" },
    { command: "me", description: "Личная статистика" },
    { command: "rules", description: "Правила игры" },
  ]);
});

function maintenanceBot() {
  const pool = {
    connect: async () => assert.fail("database should not be called"),
    query: async () => assert.fail("database should not be called"),
  } as unknown as Pool;
  const bot = createBot("123:abc", {
    pool,
    botToken: "123:abc",
    databaseUrl: "postgres://localhost/pickwinner_test",
    maintenance: true,
    ai: null,
    now: () => new Date(),
    randomIndex: () => 0,
    scriptIndex: () => 0,
  });
  bot.botInfo = {
    id: 1,
    is_bot: true,
    first_name: "Bot",
    username: "pickwinner_bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: false,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
  };
  const sent: string[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === "sendMessage") sent.push((payload as { text: string }).text);
    return { ok: true, result: true } as never;
  });
  return { bot, sent };
}

const from = { id: 5, is_bot: false, first_name: "Alex" };
const chat = { id: -100, type: "supergroup", title: "Group" } as const;

function commandUpdate(id: number, text: string) {
  return {
    update_id: id,
    message: {
      message_id: id,
      date: 0,
      chat,
      from,
      text,
      entities: [{ type: "bot_command", offset: 0, length: text.split(" ")[0]!.length }],
    },
  } as never;
}

function mentionUpdate(id: number, text: string) {
  const offset = text.indexOf("@");
  const length = text.slice(offset).split(/\s/)[0]!.length;
  return {
    update_id: id,
    message: {
      message_id: id,
      date: 0,
      chat,
      from,
      text,
      entities: [{ type: "mention", offset, length }],
    },
  } as never;
}

test("maintenance answers a mention of the bot", async () => {
  const { bot, sent } = maintenanceBot();
  await bot.handleUpdate(mentionUpdate(50, "@pickwinner_bot who won today"));
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.startsWith("Прямо сейчас вносятся изменения"));
});

test("maintenance answers an unknown command that also mentions the bot", async () => {
  const { bot, sent } = maintenanceBot();
  await bot.handleUpdate({
    update_id: 55,
    message: {
      message_id: 55,
      date: 0,
      chat,
      from,
      text: "/hello @pickwinner_bot",
      entities: [
        { type: "bot_command", offset: 0, length: 6 },
        { type: "mention", offset: 7, length: 15 },
      ],
    },
  } as never);
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.startsWith("Прямо сейчас вносятся изменения"));
});

test("a mention of another bot, a bot sender, a caption, and a plain reply do nothing", async () => {
  const { bot, sent } = maintenanceBot();
  await bot.handleUpdate(mentionUpdate(51, "@another_bot who won today"));
  await bot.handleUpdate({
    update_id: 52,
    message: {
      message_id: 52,
      date: 0,
      chat,
      from: { id: 6, is_bot: true, first_name: "Other" },
      text: "@pickwinner_bot who won today",
      entities: [{ type: "mention", offset: 0, length: 15 }],
    },
  } as never);
  await bot.handleUpdate({
    update_id: 53,
    message: {
      message_id: 53,
      date: 0,
      chat,
      from,
      caption: "@pickwinner_bot who won today",
      caption_entities: [{ type: "mention", offset: 0, length: 15 }],
    },
  } as never);
  await bot.handleUpdate({
    update_id: 54,
    message: { message_id: 54, date: 0, chat, from, text: "hello" },
  } as never);
  assert.deepEqual(sent, []);
});

test("maintenance answers a command the bot does not handle", async () => {
  const { bot, sent } = maintenanceBot();
  await bot.handleUpdate(commandUpdate(1, "/slap"));
  await bot.handleUpdate(commandUpdate(2, "/play"));
  await bot.handleUpdate(commandUpdate(3, "/slap@someone_else_bot"));
  await bot.handleUpdate(commandUpdate(4, "/slap@pickwinner_bot"));
  assert.equal(sent.length, 3);
  assert.ok(sent.every((text) => text.startsWith("Прямо сейчас вносятся изменения")));
});

test("maintenance sends nothing for a join or a leave", async () => {
  const { bot, sent } = maintenanceBot();
  await bot.handleUpdate({
    update_id: 10,
    message: { message_id: 10, date: 0, chat, from, new_chat_members: [from] },
  } as never);
  await bot.handleUpdate({
    update_id: 11,
    message: { message_id: 11, date: 0, chat, from, left_chat_member: from },
  } as never);
  assert.deepEqual(sent, []);
});

test("maintenance does not save a prize button", async () => {
  const { bot, sent } = maintenanceBot();
  await bot.handleUpdate({
    update_id: 20,
    callback_query: {
      id: "cb",
      from,
      chat_instance: "x",
      data: "prize:missing",
      message: { message_id: 20, date: 0, chat, text: "menu" },
    },
  } as never);
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.startsWith("Прямо сейчас вносятся изменения"));
});

test("a database failure during /play is a short line and the log keeps the cause", async () => {
  const token = "123:SECRET";
  const pool = {
    query: async () => {
      throw Object.assign(new Error(`connect ECONNREFUSED ${token} postgres://db.example/app`), {
        code: "ECONNREFUSED",
      });
    },
    connect: async () => {
      throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    },
  } as unknown as Pool;
  const bot = createBot(token, {
    pool,
    botToken: token,
    databaseUrl: "postgres://db.example/app",
    maintenance: false,
    ai: null,
    now: () => new Date(),
    randomIndex: () => 0,
    scriptIndex: () => 0,
  });
  bot.botInfo = {
    id: 1,
    is_bot: true,
    first_name: "Bot",
    username: "pickwinner_bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: false,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
  };
  const sent: string[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === "sendMessage") sent.push((payload as { text: string }).text);
    return { ok: true, result: true } as never;
  });
  const logged: string[] = [];
  const original = console.error;
  console.error = (line?: unknown) => {
    logged.push(String(line));
  };
  try {
    await bot.handleUpdate(commandUpdate(30, "/play"));
  } finally {
    console.error = original;
  }
  assert.deepEqual(sent, ["База данных недоступна. Попробуйте ещё раз."]);
  assert.equal(sent[0]?.includes(token), false);
  assert.match(logged[0] ?? "", /ECONNREFUSED/);
  assert.match(logged[0] ?? "", /SECRET/);
});

const welcomeText = [
  "Приз по умолчанию — «Человек дня 🌟».",
  "Создать другой приз: /prize",
  "Дальше: /reg, затем /play. Правила: /rules",
].join("\n");

function liveBot(rowCount: number) {
  const queries: string[] = [];
  const pool = {
    connect: async () => assert.fail("database should not be called"),
    query: async (sql: string) => {
      queries.push(sql);
      if (/\b(insert|update|delete)\b/i.test(sql)) assert.fail(`unexpected write: ${sql}`);
      return { rows: [], rowCount };
    },
  } as unknown as Pool;
  const bot = createBot("123:abc", {
    pool,
    botToken: "123:abc",
    databaseUrl: "postgres://localhost/pickwinner_test",
    maintenance: false,
    ai: null,
    now: () => new Date(),
    randomIndex: () => 0,
    scriptIndex: () => 0,
  });
  bot.botInfo = {
    id: 1,
    is_bot: true,
    first_name: "Bot",
    username: "pickwinner_bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: false,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
  };
  const sent: string[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === "sendMessage") sent.push((payload as { text: string }).text);
    return { ok: true, result: true } as never;
  });
  return { bot, sent, queries };
}

function memberUpdate(id: number, oldStatus: string, newStatus: string, chatType = "supergroup") {
  const user = { id: 1, is_bot: true, first_name: "Bot" };
  return {
    update_id: id,
    my_chat_member: {
      chat: { id: -100, type: chatType, title: "Group" },
      from,
      date: 0,
      old_chat_member: { status: oldStatus, user },
      new_chat_member: { status: newStatus, user },
    },
  } as never;
}

test("the bot entering a supergroup with no prize rows sends the tutorial, and again on re-entry", async () => {
  const { bot, sent, queries } = liveBot(0);
  await bot.handleUpdate(memberUpdate(40, "left", "member"));
  assert.deepEqual(sent, [welcomeText]);
  assert.equal(queries.length, 1);
  assert.match(queries[0] ?? "", /^\s*select\b[\s\S]*\bfrom prizes\b/i);
  await bot.handleUpdate(memberUpdate(41, "left", "member"));
  assert.deepEqual(sent, [welcomeText, welcomeText]);
});

test("the bot made an administrator of a group from outside sends the tutorial", async () => {
  const { bot, sent } = liveBot(0);
  await bot.handleUpdate(memberUpdate(42, "left", "administrator", "group"));
  assert.deepEqual(sent, [welcomeText]);
});

test("the bot entering a group that has a prize row sends nothing", async () => {
  const { bot, sent } = liveBot(1);
  await bot.handleUpdate(memberUpdate(43, "left", "member"));
  assert.deepEqual(sent, []);
});

test("a promotion, a private chat, and a channel send nothing and query nothing", async () => {
  const { bot, sent, queries } = liveBot(0);
  await bot.handleUpdate(memberUpdate(44, "member", "administrator"));
  await bot.handleUpdate(memberUpdate(45, "left", "member", "private"));
  await bot.handleUpdate(memberUpdate(46, "left", "member", "channel"));
  assert.deepEqual(sent, []);
  assert.deepEqual(queries, []);
});

test("maintenance sends nothing when the bot enters a group", async () => {
  const { bot, sent } = maintenanceBot();
  await bot.handleUpdate(memberUpdate(47, "left", "member"));
  assert.deepEqual(sent, []);
});
