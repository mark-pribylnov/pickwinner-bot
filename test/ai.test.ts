import assert from "node:assert/strict";
import test from "node:test";
import { askAi, buildPrompt, type AiResult, type FetchLike } from "../src/ai.js";
import type { AiConfig } from "../src/config.js";
import type { GameFacts } from "../src/facts.js";

const facts: GameFacts = {
  date: "2026-12-09",
  year: 2026,
  activePrize: "Свет",
  prizes: ["Свет", "Тьма"],
  registeredPlayers: 3,
  sender: { name: "Вася", username: "vasya", registered: true, winsForActivePrize: 1, winsTotal: 2 },
  yearTop: [{ name: "Вася", count: 1 }],
  activePrizeAllTimeTop: [{ name: "Вася", count: 2 }],
  allPrizesTop: [{ name: "Вася", count: 3 }],
  sublimeTop: [{ name: "Петя", count: 4 }],
  todayWinners: [{ prize: "Свет", name: "Вася" }],
};

const config: AiConfig = {
  baseUrl: "https://example.test/v1/",
  apiKey: "key-123",
  model: "gemini-2.5-flash-lite",
};

const prompt = { system: "sys", user: "user" };

function answer(content: unknown): FetchLike {
  return async () =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
}

test("the prompt carries the rules, the facts, and the sender", () => {
  const built = buildPrompt(facts, { firstName: "Вася", username: "vasya" }, "кто победил?");

  assert.match(built.system, /Ты — помощник бота Pickwinner/);
  assert.match(built.system, /Не придумывай числа/);
  assert.ok(built.system.includes(JSON.stringify(facts)));
  assert.equal(built.user, "Вася (@vasya) написал(а) в группе:\n«кто победил?»");
  assert.equal(
    buildPrompt(facts, { firstName: "Саша", username: "" }, "привет").user,
    "Саша (без username) написал(а) в группе:\n«привет»",
  );
});

test("askAi sends one OpenAI-compatible request and trims the answer", async () => {
  let calls = 0;
  let seenUrl = "";
  let headers: Record<string, string> = {};
  let body: Record<string, unknown> = {};
  let signal: AbortSignal | undefined;
  const fetchImpl: FetchLike = async (url, init) => {
    calls += 1;
    seenUrl = url;
    headers = init?.headers as Record<string, string>;
    body = JSON.parse(String(init?.body));
    signal = init?.signal ?? undefined;
    return new Response(JSON.stringify({ choices: [{ message: { content: "  Привет  " } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const result = await askAi(config, prompt, fetchImpl);

  assert.equal(calls, 1);
  assert.equal(seenUrl, "https://example.test/v1/chat/completions");
  assert.equal(headers.authorization, "Bearer key-123");
  assert.equal(headers["content-type"], "application/json");
  assert.ok(signal instanceof AbortSignal);
  assert.equal(body.model, "gemini-2.5-flash-lite");
  assert.equal(body.reasoning_effort, "none");
  assert.equal(body.temperature, 0.7);
  assert.equal(body.max_tokens, 400);
  assert.equal(body.tools, undefined);
  assert.deepEqual(body.messages, [
    { role: "system", content: "sys" },
    { role: "user", content: "user" },
  ]);
  assert.deepEqual(result, { ok: true, text: "Привет" });
});

test("content arrays join their text parts and long answers are cut at 4000", async () => {
  const joined = await askAi(
    config,
    prompt,
    answer([
      { type: "text", text: "При" },
      { type: "text", text: "вет" },
    ]),
  );
  assert.deepEqual(joined, { ok: true, text: "Привет" });

  const long = "я".repeat(4005);
  const cut = await askAi(config, prompt, answer(long));
  assert.equal(cut.ok, true);
  if (cut.ok) assert.equal(cut.text.length, 4000);
});

test("429 is rate_limit and detail replaces the key with [key]", async () => {
  const limited = await askAi(config, prompt, async () => new Response("slow down", { status: 429 }));
  assert.equal(limited.ok, false);
  if (!limited.ok) {
    assert.equal(limited.reason, "rate_limit");
    assert.equal(limited.detail, "HTTP 429: slow down");
  }

  const thrown = await askAi(config, prompt, async () => {
    throw new Error("bad key-123 for key-123");
  });
  assert.equal(thrown.ok, false);
  if (!thrown.ok) {
    assert.equal(thrown.reason, "failed");
    assert.equal(thrown.detail, "bad [key] for [key]");
  }
});

test("a rejected request keeps the provider detail with the key redacted", async () => {
  const denied = await askAi(
    config,
    prompt,
    async () => new Response('{"error":"bad key key-123"}', { status: 401 }),
  );
  assertFailure(denied, "failed");
  if (!denied.ok) {
    assert.match(denied.detail, /^HTTP 401: /);
    assert.ok(!denied.detail.includes("key-123"));
  }
});

test("a timeout, an unreadable body, no choices, and empty text fail without throwing", async () => {
  const timeout = await askAi(config, prompt, async () => {
    throw new DOMException("The operation was aborted.", "TimeoutError");
  });
  assert.equal(timeout.ok, false);
  if (!timeout.ok) {
    assert.equal(timeout.reason, "failed");
    assert.match(timeout.detail, /aborted/);
  }

  const unreadable = await askAi(config, prompt, async () => new Response("not json", { status: 200 }));
  assertFailure(unreadable, "failed");

  const noChoices = await askAi(
    config,
    prompt,
    async () => new Response(JSON.stringify({ choices: [] }), { status: 200 }),
  );
  assertFailure(noChoices, "failed");

  const empty = await askAi(config, prompt, answer("   "));
  assertFailure(empty, "empty");

  const serverError = await askAi(config, prompt, async () => new Response("nope", { status: 500 }));
  assertFailure(serverError, "failed");
});

function assertFailure(result: AiResult, reason: "rate_limit" | "failed" | "empty"): void {
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, reason);
}
