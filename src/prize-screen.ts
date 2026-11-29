import type { Pool } from "pg";
import { activePrizeLine, createPrizeLabel, maintenanceMessage, ru } from "./copy.js";
import { activatePrize, activateTitle, listPlayers, listPrizes } from "./db.js";
import { failureLine, logFailure } from "./failure.js";
import { prizeChoices, verifyInitData } from "./prize.js";

export type PrizeApiBody =
  | { ok: true; close: false; notice: string | null; rows: { id: string; title: string }[]; createLabel: string | null }
  | { ok: true; close: true }
  | { ok: false; message: string };

export async function prizeApi(input: {
  pool: Pool;
  maintenance: boolean;
  botToken: string;
  databaseUrl: string;
  rawBody: string;
  sendAnnouncement: (chatId: string, text: string) => Promise<void>;
}): Promise<PrizeApiBody> {
  if (input.maintenance) return { ok: false, message: maintenanceMessage().text };
  const secrets = { token: input.botToken, databaseUrl: input.databaseUrl };
  let chatId = "";
  let userId = "";
  try {
    const body = parseBody(input.rawBody);
    if (!body) return badSignature("");
    const init = verifyInitData(body.initData, input.botToken);
    if (!init) return badSignature("");
    chatId = init.chatId;
    userId = init.userId;
    const players = await listPlayers(input.pool, chatId);
    const registered = players.some((player) => player.userId === userId && player.registered);
    if (!registered) return { ok: false, message: ru.registerBeforePlay };
    if (body.prizeId) return await choose(input, chatId, userId, body.prizeId);
    if (body.create && body.query.trim() !== "") {
      const saved = await activateTitle(input.pool, chatId, body.query);
      if (!saved.ok) {
        if (saved.reason === "too_long") return listResult(ru.prizeTooLong, [], null);
        return await listFromQuery(input.pool, chatId, "");
      }
      await announce(input, chatId, saved.title);
      return { ok: true, close: true };
    }
    return await listFromQuery(input.pool, chatId, body.query);
  } catch (error) {
    logFailure({ action: "prize-screen", chatId, userId, error });
    return { ok: false, message: failureLine(error, secrets) };
  }
}

async function choose(
  input: {
    pool: Pool;
    sendAnnouncement: (chatId: string, text: string) => Promise<void>;
  },
  chatId: string,
  userId: string,
  prizeId: string,
): Promise<PrizeApiBody> {
  const result = await activatePrize(input.pool, chatId, prizeId);
  if (result.status === "missing") {
    logFailure({
      action: "prize-screen",
      chatId,
      userId,
      error: new Error(`prize unavailable ${prizeId}`),
    });
    return { ok: false, message: ru.prizeUnavailable };
  }
  await announce(input, chatId, result.title);
  return { ok: true, close: true };
}

async function announce(
  input: { sendAnnouncement: (chatId: string, text: string) => Promise<void> },
  chatId: string,
  title: string,
): Promise<void> {
  await input.sendAnnouncement(chatId, activePrizeLine(title));
}

async function listFromQuery(pool: Pool, chatId: string, query: string): Promise<PrizeApiBody> {
  const choices = prizeChoices(await listPrizes(pool, chatId), query);
  if (choices.kind === "too_long") return listResult(ru.prizeTooLong, [], null);
  return listResult(
    null,
    choices.rows.map((row) => ({ id: row.id, title: row.title })),
    choices.createTitle === null ? null : createPrizeLabel(choices.createTitle),
  );
}

function listResult(
  notice: string | null,
  rows: { id: string; title: string }[],
  createLabel: string | null,
): PrizeApiBody {
  return { ok: true, close: false, notice, rows, createLabel };
}

function badSignature(chatId: string): PrizeApiBody {
  logFailure({
    action: "prize-screen",
    chatId,
    userId: "",
    error: new Error("bad init data"),
  });
  return { ok: false, message: ru.checkFailed };
}

function parseBody(raw: string): { initData: string; query: string; prizeId: string | null; create: boolean } | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const body = value as { initData?: unknown; query?: unknown; prizeId?: unknown; create?: unknown };
  if (typeof body.initData !== "string") return null;
  return {
    initData: body.initData,
    query: typeof body.query === "string" ? body.query : "",
    prizeId: typeof body.prizeId === "string" ? body.prizeId : null,
    create: body.create === true,
  };
}

export function prizePage(maintenance: boolean): string {
  const boot = JSON.stringify({ maintenance: maintenance ? maintenanceMessage().text : null }).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Приз</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  body { font: 16px/1.4 system-ui, sans-serif; margin: 0; padding: 16px; background: var(--tg-theme-bg-color, #fff); color: var(--tg-theme-text-color, #111); }
  input, button { font: inherit; width: 100%; box-sizing: border-box; }
  input { padding: 12px; margin: 0 0 12px; }
  button { text-align: left; padding: 12px; margin: 0 0 8px; }
  #notice { min-height: 1.4em; }
</style>
</head>
<body>
<p id="notice"></p>
<input id="q" type="text" autocomplete="off" placeholder="Название приза">
<div id="rows"></div>
<script id="boot" type="application/json">${boot}</script>
<script>
const boot = JSON.parse(document.getElementById("boot").textContent);
const notice = document.querySelector("#notice");
const input = document.querySelector("#q");
const list = document.querySelector("#rows");
if (boot.maintenance) {
  notice.textContent = boot.maintenance;
  input.remove();
  list.remove();
} else {
  const app = window.Telegram && window.Telegram.WebApp;
  if (app && app.ready) app.ready();
  input.addEventListener("input", function () { post({ query: input.value }); });
  post({ query: "" });
  function post(extra) {
    const body = { initData: app && app.initData ? app.initData : "", query: input.value };
    if (extra.prizeId) body.prizeId = extra.prizeId;
    if (extra.create) body.create = true;
    fetch("/prize", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (res) { return res.json(); })
      .then(render)
      .catch(function () { notice.textContent = "Ошибка: не удалось открыть экран."; });
  }
  function render(data) {
    if (data.close) {
      if (app && app.close) app.close();
      return;
    }
    notice.textContent = data.ok ? (data.notice || "") : (data.message || "");
    list.textContent = "";
    if (!data.ok) return;
    data.rows.forEach(function (row) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = row.title;
      button.addEventListener("click", function () { post({ prizeId: row.id }); });
      list.appendChild(button);
    });
    if (data.createLabel) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = data.createLabel;
      button.addEventListener("click", function () { post({ create: true }); });
      list.appendChild(button);
    }
  }
}
</script>
</body>
</html>`;
}
