import assert from "node:assert/strict";
import test from "node:test";
import { maintenanceFrom, readConfig } from "../src/config.js";

test("readConfig requires the token and the database url", () => {
  assert.throws(() => readConfig({}), /BOT_TOKEN is required/);
  assert.throws(() => readConfig({ BOT_TOKEN: "token" }), /DATABASE_URL is required/);
  assert.deepEqual(readConfig({ BOT_TOKEN: " token ", DATABASE_URL: " postgres://db " }), {
    botToken: "token",
    databaseUrl: "postgres://db",
    webhook: null,
    ai: null,
  });
});

test("readConfig stays on long polling unless a webhook secret is set", () => {
  assert.equal(readConfig({ BOT_TOKEN: "token", DATABASE_URL: "postgres://db", PORT: "8080" }).webhook, null);
});

test("readConfig listens for a webhook when the secret is set", () => {
  assert.deepEqual(
    readConfig({
      BOT_TOKEN: "token",
      DATABASE_URL: "postgres://db",
      WEBHOOK_SECRET: " abc_DEF-123 ",
    }),
    {
      botToken: "token",
      databaseUrl: "postgres://db",
      webhook: { secret: "abc_DEF-123", url: null, port: 8080 },
      ai: null,
    },
  );
  assert.equal(
    readConfig({
      BOT_TOKEN: "token",
      DATABASE_URL: "postgres://db",
      WEBHOOK_SECRET: "secret",
      PORT: "9090",
      WEBHOOK_URL: "https://pickwinner-abc.europe-west1.run.app/ignored",
    }).webhook?.url,
    "https://pickwinner-abc.europe-west1.run.app/telegram",
  );
});

test("readConfig rejects a webhook url or secret Telegram will refuse", () => {
  const base = { BOT_TOKEN: "token", DATABASE_URL: "postgres://db", WEBHOOK_SECRET: "secret" };
  assert.throws(() => readConfig({ ...base, WEBHOOK_URL: "http://example.com" }), /WEBHOOK_URL must be an https URL/);
  assert.throws(() => readConfig({ ...base, WEBHOOK_URL: "not a url" }), /WEBHOOK_URL must be an https URL/);
  assert.throws(
    () => readConfig({ BOT_TOKEN: "token", DATABASE_URL: "postgres://db", WEBHOOK_URL: "https://example.com" }),
    /WEBHOOK_SECRET is required/,
  );
  assert.throws(() => readConfig({ ...base, WEBHOOK_SECRET: "has space" }), /WEBHOOK_SECRET/);
  assert.throws(() => readConfig({ ...base, PORT: "nope" }), /PORT must be a number/);
});

test("maintenance is on only for the exact flag", () => {
  assert.equal(maintenanceFrom({ MAINTENANCE: "1" }), true);
  assert.equal(maintenanceFrom({ MAINTENANCE: "true" }), false);
  assert.equal(maintenanceFrom({}), false);
});

test("readConfig builds the AI settings only when the key is set", () => {
  const base = { BOT_TOKEN: "token", DATABASE_URL: "postgres://db" };
  assert.equal(readConfig(base).ai, null);
  assert.deepEqual(readConfig({ ...base, AI_API_KEY: " key " }).ai, {
    apiKey: "key",
    model: "gemini-2.5-flash-lite",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
  });
  assert.deepEqual(readConfig({ ...base, AI_API_KEY: "key", AI_MODEL: " gemini-2.0-flash ", AI_BASE_URL: " https://example.com/v1/ " }).ai, {
    apiKey: "key",
    model: "gemini-2.0-flash",
    baseUrl: "https://example.com/v1/",
  });
  // blank model and base URL fall back to the defaults
  assert.deepEqual(readConfig({ ...base, AI_API_KEY: "key", AI_MODEL: "  ", AI_BASE_URL: "  " }).ai, {
    apiKey: "key",
    model: "gemini-2.5-flash-lite",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
  });
});

test("readConfig picks the model from the AI base url", () => {
  const base = { BOT_TOKEN: "token", DATABASE_URL: "postgres://db" };
  assert.deepEqual(readConfig({ ...base, AI_API_KEY: "key", AI_BASE_URL: "https://api.groq.com/openai/v1/" }).ai, {
    apiKey: "key",
    model: "qwen/qwen3.8-27b",
    baseUrl: "https://api.groq.com/openai/v1/",
  });
  assert.equal(
    readConfig({ ...base, AI_API_KEY: "key", AI_BASE_URL: "https://api.groq.com/openai/v1/", AI_MODEL: "  " }).ai
      ?.model,
    "qwen/qwen3.8-27b",
  );
  assert.equal(
    readConfig({ ...base, AI_API_KEY: "key", AI_BASE_URL: "https://api.groq.com/openai/v1/", AI_MODEL: " custom " })
      .ai?.model,
    "custom",
  );
  assert.equal(readConfig({ ...base, AI_BASE_URL: "https://example.com/v1/" }).ai, null);
  assert.throws(
    () => readConfig({ ...base, AI_API_KEY: "key", AI_BASE_URL: "https://example.com/v1/" }),
    /AI_MODEL is required/,
  );
});

test("readConfig refuses a non-https AI base url", () => {
  const base = { BOT_TOKEN: "token", DATABASE_URL: "postgres://db" };
  assert.throws(() => readConfig({ ...base, AI_BASE_URL: "http://example.com/" }), /AI_BASE_URL/);
  assert.throws(() => readConfig({ ...base, AI_BASE_URL: "not a url" }), /AI_BASE_URL/);
  assert.throws(() => readConfig({ ...base, AI_BASE_URL: "https://example.com/v1" }), /AI_BASE_URL/);
});
