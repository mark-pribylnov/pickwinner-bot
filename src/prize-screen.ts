import type { Pool } from "pg";
import { activePrizeLine, createPrizeLabel, currentPrizeLine, maintenanceMessage, ru } from "./copy.js";
import { activatePrize, activateTitle, getActivePrize, listPlayers, listPrizes } from "./db.js";
import { failureLine, logFailure } from "./failure.js";
import { prizeChoices, verifyInitData } from "./prize.js";

export type PrizeApiBody =
  | {
      ok: true;
      close: false;
      notice: string | null;
      currentLine: string | null;
      rows: { id: string; title: string }[];
      createLabel: string | null;
    }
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
      if (!saved.ok) return await listFromQuery(input.pool, chatId, saved.reason === "too_long" ? body.query : "");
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
  const [active, prizes] = await Promise.all([getActivePrize(pool, chatId), listPrizes(pool, chatId)]);
  const currentLine = active ? currentPrizeLine(active.title) : null;
  const choices = prizeChoices(prizes, query);
  if (choices.kind === "too_long") return listResult(ru.prizeTooLong, currentLine, [], null);
  return listResult(
    null,
    currentLine,
    choices.rows.map((row) => ({ id: row.id, title: row.title })),
    choices.createTitle === null ? null : createPrizeLabel(choices.createTitle),
  );
}

function listResult(
  notice: string | null,
  currentLine: string | null,
  rows: { id: string; title: string }[],
  createLabel: string | null,
): PrizeApiBody {
  return { ok: true, close: false, notice, currentLine, rows, createLabel };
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
  const existsLabel = JSON.stringify(ru.prizeExists);
  const freshLabel = JSON.stringify(ru.prizeNew);
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Приз</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
  :root {
    color-scheme: light;
    --bg: #ffffff;
    --text: #000000;
    --muted: #8e8e93;
    --field: #f2f2f7;
    --line: #e5e5ea;
    --press: #f2f2f7;
    --create: #007aff;
  }
  :root[data-theme="dark"] {
    color-scheme: dark;
    --bg: #1c1c1e;
    --text: #ffffff;
    --muted: #8e8e93;
    --field: #2c2c2e;
    --line: #38383a;
    --press: #2c2c2e;
    --create: #0a84ff;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); color: var(--text); max-width: 100%; overflow-x: hidden; }
  body { font: 16px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 12px 16px 24px; }
  h1 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.2; text-align: center; }
  #current { margin: 2px 0 14px; min-height: 1.2em; color: var(--muted); font-size: 13px; line-height: 1.3; text-align: center; }
  input { display: block; width: 100%; min-width: 0; margin: 0 0 8px; padding: 10px 12px; border: 0; border-radius: 10px; background: var(--field); color: var(--text); font: inherit; outline: none; }
  input::placeholder { color: var(--muted); }
  #notice { margin: 0 0 8px; color: var(--muted); font-size: 13px; }
  #notice:empty { display: none; }
  button.row { display: block; width: 100%; max-width: 100%; min-width: 0; margin: 0; padding: 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: transparent; color: var(--text); font: inherit; line-height: 1.3; text-align: left; white-space: normal; cursor: pointer; -webkit-appearance: none; appearance: none; }
  button.row:active { background: var(--press); }
  button.row .line { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 100%; min-width: 0; padding: 12px 2px; white-space: normal; }
  button.row .name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; white-space: normal; line-height: 1.3; }
  button.row .meta { flex: 0 0 auto; color: var(--muted); font-size: 13px; line-height: 1.2; white-space: nowrap; }
  button.row.create, button.row.create .meta { color: var(--create); }
</style>
<script>
(function () {
  var app = window.Telegram && window.Telegram.WebApp;
  function applyTheme() {
    var dark = !!(app && app.colorScheme === "dark");
    var bg = dark ? "#1c1c1e" : "#ffffff";
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", dark ? "dark" : "light");
    if (!app) return;
    try {
      if (app.setHeaderColor) app.setHeaderColor(bg);
      if (app.setBackgroundColor) app.setBackgroundColor(bg);
      if (app.setBottomBarColor) app.setBottomBarColor(bg);
    } catch (error) {}
  }
  applyTheme();
  if (app && app.onEvent) app.onEvent("themeChanged", applyTheme);
})();
</script>
</head>
<body>
<h1>Приз</h1>
<p id="current"></p>
<input id="q" type="text" autocomplete="off" placeholder="Название приза">
<p id="notice"></p>
<div id="rows"></div>
<script id="boot" type="application/json">${boot}</script>
<script>
const boot = JSON.parse(document.getElementById("boot").textContent);
const existsLabel = ${existsLabel};
const freshLabel = ${freshLabel};
const current = document.querySelector("#current");
const notice = document.querySelector("#notice");
const input = document.querySelector("#q");
const list = document.querySelector("#rows");
const app = window.Telegram && window.Telegram.WebApp;
if (app && app.ready) app.ready();
if (boot.maintenance) {
  notice.textContent = boot.maintenance;
  current.remove();
  input.remove();
  list.remove();
} else {
  input.addEventListener("input", function () { post({ query: input.value }); });
  input.focus();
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
    if (data.ok) current.textContent = data.currentLine || "";
    list.textContent = "";
    if (!data.ok) return;
    data.rows.forEach(function (row) {
      list.appendChild(rowButton(row.title, existsLabel, "row", function () { post({ prizeId: row.id }); }));
    });
    if (data.createLabel) {
      list.appendChild(rowButton(data.createLabel, freshLabel, "row create", function () { post({ create: true }); }));
    }
  }
  function rowButton(title, meta, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    const line = document.createElement("span");
    line.className = "line";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = title;
    const tag = document.createElement("span");
    tag.className = "meta";
    tag.textContent = meta;
    line.appendChild(name);
    line.appendChild(tag);
    button.appendChild(line);
    button.addEventListener("click", onClick);
    return button;
  }
}
</script>
</body>
</html>`;
}
