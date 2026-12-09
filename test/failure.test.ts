import assert from "node:assert/strict";
import test from "node:test";
import { GrammyError } from "grammy";
import { ru } from "../src/copy.js";
import { failureLine, logStartupFailure, reportFailure } from "../src/failure.js";

const secrets = { token: "123:SECRET", databaseUrl: "postgres://user:pw@db.example:5432/app" };

test("database failures use the fixed lines", () => {
  assert.equal(
    failureLine(Object.assign(new Error("sorry"), { code: "53300" }), secrets),
    ru.dbBusy,
  );
  assert.equal(
    failureLine(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }), secrets),
    ru.dbDown,
  );
});

test("a telegram rejection hides the description and the token", () => {
  const error = new GrammyError(
    "Call to 'sendMessage' failed!",
    { ok: false, error_code: 400, description: `Bad Request: chat not found ${secrets.token}` },
    "sendMessage",
    {},
  );
  const line = failureLine(error, secrets);
  assert.equal(line, ru.telegramRejected);
  assert.equal(line.startsWith("Ошибка:"), true);
  assert.equal(line.includes(secrets.token), false);
  assert.equal(line.includes("chat not found"), false);
  assert.equal(line.includes("Bad Request"), false);
});

test("any other error is one sanitized line of at most 120 code units", () => {
  const error = new Error(`boom ${secrets.token} at ${secrets.databaseUrl}\nnext line`);
  const line = failureLine(error, secrets);
  assert.equal(line.startsWith("Ошибка: "), true);
  assert.equal(line.includes(secrets.token), false);
  assert.equal(line.includes("db.example"), false);
  assert.equal(line.includes("next line"), false);
  const long = failureLine(new Error("я".repeat(200)), { token: "", databaseUrl: "" });
  assert.equal(long, `Ошибка: ${"я".repeat(120)}`);
});

test("an AI key in an error is stripped from the short line", () => {
  const line = failureLine(new Error("provider said key-123"), { ...secrets, aiKey: "key-123" });
  assert.equal(line.includes("key-123"), false);
  assert.match(line, /provider said/);
});

test("the log keeps the full error and a failed short line stops there", async () => {
  const error = new GrammyError(
    "Call to 'sendMessage' failed!",
    { ok: false, error_code: 400, description: `Bad Request: ${secrets.token}` },
    "sendMessage",
    {},
  );
  const logged: string[] = [];
  const original = console.error;
  console.error = (line?: unknown) => {
    logged.push(String(line));
  };
  const sent: string[] = [];
  try {
    await reportFailure(
      error,
      { action: "pw", chatId: "-100", userId: "5", token: secrets.token, databaseUrl: secrets.databaseUrl },
      async (text) => {
        sent.push(text);
        throw new Error("send failed");
      },
    );
  } finally {
    console.error = original;
  }
  assert.deepEqual(sent, [ru.telegramRejected]);
  assert.equal(logged.length, 2);
  assert.match(logged[0] ?? "", /Bad Request/);
  assert.match(logged[0] ?? "", new RegExp(secrets.token.replace(":", "\\:")));
  assert.match(logged[0] ?? "", /"chatId":"-100"/);
  assert.match(logged[0] ?? "", /"userId":"5"/);
  assert.match(logged[0] ?? "", /"action":"pw"/);
  assert.match(logged[1] ?? "", /send failed/);
});

test("startup logs the message and the stack", () => {
  const error = new Error("connection reset");
  error.stack = "connection reset\n    at migrate";
  const logged: string[] = [];
  const original = console.error;
  console.error = (line?: unknown) => {
    logged.push(String(line));
  };
  try {
    logStartupFailure(error);
  } finally {
    console.error = original;
  }
  assert.match(logged[0] ?? "", /connection reset/);
  assert.match(logged[0] ?? "", /at migrate/);
});
