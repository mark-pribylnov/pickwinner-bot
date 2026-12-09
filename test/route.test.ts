import assert from "node:assert/strict";
import test from "node:test";
import { maintenanceMessage, ru } from "../src/copy.js";
import { textReply } from "../src/reply.js";
import { dispatch, enteredFromOutside, isGroupChat, route, type RouteDeps, type RouteEvent } from "../src/route.js";

const actor = { chatId: "1", userId: "2", username: "alex", firstName: "Alex" };

function spies(): RouteDeps & { calls: string[] } {
  const calls: string[] = [];
  const reply = (name: string) => async () => {
    calls.push(name);
    return textReply("ok");
  };
  return {
    calls,
    register: reply("register"),
    play: reply("play"),
    yearStats: reply("yearStats"),
    allTimeStats: reply("allTimeStats"),
    sublimeStats: reply("sublimeStats"),
    totalStats: reply("totalStats"),
    me: reply("me"),
    prize: async (_actor, argument) => {
      calls.push(`prize:${argument}`);
      return textReply("ok");
    },
    ask: async (_actor, text) => {
      calls.push(`ask:${text}`);
      return textReply("ok");
    },
    memberLeft: async () => {
      calls.push("left");
    },
    memberJoined: async () => {
      calls.push("joined");
    },
    botEntered: async () => {
      calls.push("botEntered");
      return textReply("welcome");
    },
  };
}

const command = (name: string, chatType: string): RouteEvent => ({
  kind: "command",
  command: name,
  chatType,
  actor,
});

test("only groups and supergroups are game chats", () => {
  assert.equal(isGroupChat("group"), true);
  assert.equal(isGroupChat("supergroup"), true);
  assert.equal(isGroupChat("private"), false);
  assert.equal(isGroupChat("channel"), false);
  assert.equal(isGroupChat(undefined), false);
});

test("a private /play asks to join a group and calls nothing", async () => {
  const deps = spies();
  assert.deepEqual(await route(command("play", "private"), deps), textReply(ru.addToGroup));
  assert.deepEqual(await route(command("stats", "channel"), deps), textReply(ru.addToGroup));
  assert.deepEqual(deps.calls, []);
});

test("private rules, start, and help answer without the game", async () => {
  const deps = spies();
  assert.deepEqual(await route(command("rules", "private"), deps), textReply(ru.rules));
  assert.deepEqual(await route(command("start", "private"), deps), textReply(ru.help));
  assert.deepEqual(await route(command("help", "private"), deps), textReply(ru.help));
  assert.deepEqual(deps.calls, []);
});

test("each group command calls its handler", async () => {
  const deps = spies();
  const expected = [
    ["play", "play"],
    ["reg", "register"],
    ["prize", "prize:"],
    ["stats", "yearStats"],
    ["all", "allTimeStats"],
    ["total", "totalStats"],
    ["old", "sublimeStats"],
    ["me", "me"],
  ] as const;
  for (const [name, call] of expected) {
    assert.deepEqual(await route(command(name, "group"), deps), textReply("ok"));
    assert.equal(deps.calls.at(-1), call);
  }
  assert.deepEqual(deps.calls, [
    "play",
    "register",
    "prize:",
    "yearStats",
    "allTimeStats",
    "totalStats",
    "sublimeStats",
    "me",
  ]);
  assert.deepEqual(await route({ ...command("prize", "group"), argument: "Кот" }, deps), textReply("ok"));
  assert.equal(deps.calls.at(-1), "prize:Кот");
});

test("the old pw commands do nothing", async () => {
  const deps = spies();
  for (const name of ["pw", "pwreg", "pwprize", "pwstats", "pwall", "pwtotal", "pwold", "pwme", "pwrules", "register"]) {
    assert.equal(await route(command(name, "group"), deps), null);
  }
  assert.deepEqual(deps.calls, []);
});

test("maintenance answers every command and calls nothing", async () => {
  const deps = spies();
  for (const chatType of ["private", "group"]) {
    for (const name of ["play", "prize", "total"]) {
      assert.deepEqual(
        await dispatch({ maintenance: true, event: command(name, chatType) }, deps),
        maintenanceMessage(),
      );
    }
  }
  assert.deepEqual(deps.calls, []);
});

test("a group mention asks the assistant with the stripped text", async () => {
  const deps = spies();
  const event: RouteEvent = { kind: "mention", chatType: "group", actor, text: "who won today" };
  assert.deepEqual(await route(event, deps), textReply("ok"));
  assert.deepEqual(deps.calls, ["ask:who won today"]);
});

test("a private or channel mention does nothing", async () => {
  const deps = spies();
  for (const chatType of ["private", "channel"]) {
    assert.equal(await route({ kind: "mention", chatType, actor, text: "who won today" }, deps), null);
  }
  assert.deepEqual(deps.calls, []);
});

test("maintenance answers a mention with the maintenance line", async () => {
  const deps = spies();
  const event: RouteEvent = { kind: "mention", chatType: "group", actor, text: "who won today" };
  assert.deepEqual(await dispatch({ maintenance: true, event }, deps), maintenanceMessage());
  assert.deepEqual(deps.calls, []);
});

test("a group leave during maintenance is ignored", async () => {
  const deps = spies();
  const event: RouteEvent = { kind: "left", chatType: "group", chatId: "1", userId: "2" };
  assert.equal(await dispatch({ maintenance: true, event }, deps), null);
  assert.deepEqual(deps.calls, []);
});

test("a group leave outside maintenance still records it", async () => {
  const deps = spies();
  const event: RouteEvent = { kind: "left", chatType: "group", chatId: "1", userId: "2" };
  assert.equal(await dispatch({ maintenance: false, event }, deps), null);
  assert.deepEqual(deps.calls, ["left"]);
});

test("leave and join are ignored outside a group", async () => {
  const deps = spies();
  assert.equal(await route({ kind: "left", chatType: "private", chatId: "1", userId: "2" }, deps), null);
  assert.equal(await route({ kind: "joined", chatType: "channel", actor }, deps), null);
  assert.deepEqual(deps.calls, []);
});

test("the bot announces only when it enters a group from outside", async () => {
  assert.equal(enteredFromOutside("left", "member"), true);
  assert.equal(enteredFromOutside("kicked", "administrator"), true);
  assert.equal(enteredFromOutside("left", "creator"), true);
  assert.equal(enteredFromOutside("kicked", "restricted"), true);
  assert.equal(enteredFromOutside("member", "administrator"), false);
  assert.equal(enteredFromOutside("administrator", "member"), false);
  assert.equal(enteredFromOutside("left", "left"), false);
  assert.equal(enteredFromOutside("member", "kicked"), false);

  const entered = {
    kind: "botEntered" as const,
    chatType: "supergroup",
    chatId: "1",
    oldStatus: "left",
    newStatus: "member",
  };
  const deps = spies();
  assert.deepEqual(await route(entered, deps), textReply("welcome"));
  assert.deepEqual(deps.calls, ["botEntered"]);

  const admin = spies();
  assert.deepEqual(await route({ ...entered, chatType: "group", oldStatus: "kicked", newStatus: "administrator" }, admin), textReply("welcome"));
  assert.deepEqual(admin.calls, ["botEntered"]);

  const promoted = spies();
  assert.equal(await route({ ...entered, oldStatus: "member", newStatus: "administrator" }, promoted), null);
  assert.deepEqual(promoted.calls, []);

  const privateChat = spies();
  assert.equal(await route({ ...entered, chatType: "private" }, privateChat), null);
  const channel = spies();
  assert.equal(await route({ ...entered, chatType: "channel" }, channel), null);
  assert.deepEqual(privateChat.calls, []);
  assert.deepEqual(channel.calls, []);

  const maintenance = spies();
  assert.equal(await dispatch({ maintenance: true, event: entered }, maintenance), null);
  assert.deepEqual(maintenance.calls, []);
});
