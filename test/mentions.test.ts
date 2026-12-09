import assert from "node:assert/strict";
import test from "node:test";
import { botQuestion, type MentionEntity } from "../src/mentions.js";

function mentionAt(text: string, needle: string, from = 0): MentionEntity {
  return { type: "mention", offset: text.indexOf(needle, from), length: needle.length };
}

test("the bot mention is found case-insensitively and removed", () => {
  assert.equal(
    botQuestion(
      { text: "say who won @PickWinner_Bot", entities: [mentionAt("say who won @PickWinner_Bot", "@PickWinner_Bot")] },
      "pickwinner_bot",
    ),
    "say who won",
  );
});

test("another user's mention stays; every bot mention is removed", () => {
  const text = "hi @other and @bot";
  assert.equal(
    botQuestion({ text, entities: [mentionAt(text, "@other"), mentionAt(text, "@bot")] }, "bot"),
    "hi @other and",
  );
});

test("a command at offset 0 is not a question", () => {
  assert.equal(
    botQuestion({ text: "/play@pickwinner_bot", entities: [{ type: "bot_command", offset: 0, length: 20 }] }, "pickwinner_bot"),
    null,
  );
  assert.equal(
    botQuestion({ text: "/hello@pickwinner_bot", entities: [{ type: "bot_command", offset: 0, length: 21 }] }, "pickwinner_bot"),
    null,
  );
});

test("a mention-only message leaves an empty question", () => {
  assert.equal(
    botQuestion({ text: "@pickwinner_bot", entities: [mentionAt("@pickwinner_bot", "@pickwinner_bot")] }, "pickwinner_bot"),
    "",
  );
});

test("no mention, no entities, and an empty username return null", () => {
  assert.equal(botQuestion({ text: "hello" }, "pickwinner_bot"), null);
  assert.equal(botQuestion({ text: "@pickwinner_bot" }, ""), null);
});

test("a newline between mentions collapses to one space", () => {
  const text = "hi\n@bot\nand @bot";
  assert.equal(
    botQuestion(
      { text, entities: [mentionAt(text, "@bot"), mentionAt(text, "@bot", text.indexOf("@bot") + "@bot".length)] },
      "bot",
    ),
    "hi and",
  );
});
