import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";
import { activePrizeLine, createPrizeLabel, currentPrizeLine, deletedPrizeLine, maintenanceMessage, ru } from "./copy.js";
import { activatePrize, activateTitle, deletePrize, findPrizeByKey, getActivePrize, listPlayers, listPrizes } from "./db.js";
import { failureLine, logFailure } from "./failure.js";
import { displayTitle, matchKey, prizeChoices, titleIssue, verifyInitData } from "./prize.js";

const trashIcon = readFileSync(
  fileURLToPath(new URL("../docs/superpowers/specs/assets/trash-ff3b30.png", import.meta.url)),
).toString("base64");

export type PrizeApiBody =
  | {
      ok: true;
      close: false;
      notice: string | null;
      currentLine: string | null;
      rows: { id: string; title: string; plain?: boolean }[];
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
    if (body.deleteId) return await removePrize(input, chatId, userId, body.deleteId);
    if (body.prizeId) return await choose(input, chatId, userId, body.prizeId);
    if (body.create && body.query.trim() !== "") {
      const saved = await activateTitle(input.pool, chatId, body.query);
      if (!saved.ok) return await listFromQuery(input.pool, chatId, saved.reason === "too_long" ? body.query : "");
      await announce(input, chatId, saved.title);
      return { ok: true, close: true };
    }
    if (body.list) return await listAll(input.pool, chatId);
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

async function removePrize(
  input: {
    pool: Pool;
    sendAnnouncement: (chatId: string, text: string) => Promise<void>;
  },
  chatId: string,
  userId: string,
  prizeId: string,
): Promise<PrizeApiBody> {
  const result = await deletePrize(input.pool, chatId, prizeId);
  if (result.status === "missing") {
    logFailure({
      action: "prize-screen",
      chatId,
      userId,
      error: new Error(`prize unavailable ${prizeId}`),
    });
    return { ok: false, message: ru.prizeUnavailable };
  }
  await input.sendAnnouncement(chatId, deletedPrizeLine(result.title));
  return listAll(input.pool, chatId);
}

async function listAll(pool: Pool, chatId: string): Promise<PrizeApiBody> {
  const prizes = await listPrizes(pool, chatId);
  return listResult(
    null,
    null,
    prizes.map((row) => ({ id: row.id, title: row.title })),
    null,
  );
}

async function listFromQuery(pool: Pool, chatId: string, query: string): Promise<PrizeApiBody> {
  const [active, prizes] = await Promise.all([getActivePrize(pool, chatId), listPrizes(pool, chatId)]);
  const currentLine = active ? currentPrizeLine(active.title) : null;
  const issue = titleIssue(query);
  if (issue === "too_long") return listResult(ru.prizeTooLong, currentLine, [], null);
  if (issue !== "empty") {
    const found = await findPrizeByKey(pool, chatId, matchKey(displayTitle(query)));
    if (found?.deleted) {
      return listResult(null, currentLine, [{ id: found.id, title: found.title, plain: true }], null);
    }
  }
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
  rows: { id: string; title: string; plain?: boolean }[],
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

function parseBody(
  raw: string,
): { initData: string; query: string; prizeId: string | null; create: boolean; list: boolean; deleteId: string | null } | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const body = value as {
    initData?: unknown;
    query?: unknown;
    prizeId?: unknown;
    create?: unknown;
    list?: unknown;
    deleteId?: unknown;
  };
  if (typeof body.initData !== "string") return null;
  return {
    initData: body.initData,
    query: typeof body.query === "string" ? body.query : "",
    prizeId: typeof body.prizeId === "string" ? body.prizeId : null,
    create: body.create === true,
    list: body.list === true,
    deleteId: typeof body.deleteId === "string" && body.deleteId !== "" ? body.deleteId : null,
  };
}

export function prizePage(maintenance: boolean): string {
  const boot = JSON.stringify({ maintenance: maintenance ? maintenanceMessage().text : null }).replace(/</g, "\\u003c");
  const existsLabel = JSON.stringify(ru.prizeExists);
  const freshLabel = JSON.stringify(ru.prizeNew);
  const listHeading = JSON.stringify(ru.allPrizes);
  const deleteNote = JSON.stringify(ru.deletePrizeNote);
  const backLabel = JSON.stringify(ru.back);
  const deleteLabel = JSON.stringify(ru.deletePrize);
  const deleteLead = JSON.stringify("Удалить приз «");
  const deleteTail = JSON.stringify("»?");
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
  .prize-row { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid var(--line); padding: 12px 2px; }
  .prize-row .name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
  button.trash { flex: 0 0 auto; width: 22px; height: 22px; margin: 0; padding: 0; border: 0; background: transparent; cursor: pointer; }
  button.trash img { display: block; width: 22px; height: 22px; }
  #shade { display: none; position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); }
  #shade.open { display: block; }
  #sheet { position: absolute; left: 0; right: 0; bottom: 0; background: var(--bg); color: var(--text); padding: 16px 16px 24px; }
  #ask { margin: 0 0 8px; font-weight: 600; }
  #note { margin: 0; }
  #sheet .actions { display: flex; gap: 8px; margin-top: 16px; }
  #sheet button { flex: 1; border: 0; border-radius: 10px; padding: 12px; font: inherit; cursor: pointer; }
  .back { background: var(--field); color: var(--text); }
  .confirm { background: #ff3b30; color: #ffffff; }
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
<div id="shade">
  <div id="sheet">
    <p id="ask"></p>
    <p id="note"></p>
    <div class="actions">
      <button type="button" id="back" class="back"></button>
      <button type="button" id="confirm" class="confirm"></button>
    </div>
  </div>
</div>
<script id="boot" type="application/json">${boot}</script>
<script>
const boot = JSON.parse(document.getElementById("boot").textContent);
const existsLabel = ${existsLabel};
const freshLabel = ${freshLabel};
const listHeading = ${listHeading};
const deleteNote = ${deleteNote};
const backLabel = ${backLabel};
const deleteLabel = ${deleteLabel};
const deleteLead = ${deleteLead};
const deleteTail = ${deleteTail};
const trashSrc = ${JSON.stringify(`data:image/png;base64,${trashIcon}`)};
const current = document.querySelector("#current");
const notice = document.querySelector("#notice");
const input = document.querySelector("#q");
const list = document.querySelector("#rows");
const shade = document.querySelector("#shade");
const app = window.Telegram && window.Telegram.WebApp;
if (app && app.ready) app.ready();
var startParam = app && app.initDataUnsafe && typeof app.initDataUnsafe.start_param === "string" ? app.initDataUnsafe.start_param : "";
var listMode = startParam.indexOf("all-") === 0;
if (listMode) {
  document.querySelector("h1").textContent = listHeading;
  current.remove();
  input.remove();
}
if (boot.maintenance) {
  notice.textContent = boot.maintenance;
  if (current.parentNode) current.remove();
  if (input.parentNode) input.remove();
  list.remove();
  shade.remove();
} else if (listMode) {
  var pendingId = "";
  document.querySelector("#note").textContent = deleteNote;
  document.querySelector("#back").textContent = backLabel;
  document.querySelector("#back").addEventListener("click", function () {
    shade.classList.remove("open");
  });
  document.querySelector("#confirm").textContent = deleteLabel;
  document.querySelector("#confirm").addEventListener("click", function () {
    if (!pendingId) return;
    post({ deleteId: pendingId });
  });
  post({ list: true });
  function post(extra) {
    var body = { initData: app && app.initData ? app.initData : "" };
    if (extra.prizeId) body.prizeId = extra.prizeId;
    if (extra.deleteId) body.deleteId = extra.deleteId;
    if (extra.list) body.list = true;
    fetch("/prize", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (res) { return res.json(); })
      .then(render)
      .catch(function () { notice.textContent = "Ошибка: не удалось открыть экран."; });
  }
  function render(data) {
    if (!data.ok) {
      shade.classList.remove("open");
      notice.textContent = data.message || "";
      return;
    }
    notice.textContent = "";
    paintList(data.rows || []);
    shade.classList.remove("open");
  }
  function paintList(rows) {
    list.textContent = "";
    rows.forEach(function (row) {
      var line = document.createElement("div");
      line.className = "prize-row";
      var name = document.createElement("span");
      name.className = "name";
      name.textContent = row.title;
      var button = document.createElement("button");
      button.type = "button";
      button.className = "trash";
      var img = document.createElement("img");
      img.src = trashSrc;
      img.width = 22;
      img.height = 22;
      img.alt = "";
      button.appendChild(img);
      button.addEventListener("click", function () {
        pendingId = row.id;
        document.querySelector("#ask").textContent = deleteLead + row.title + deleteTail;
        shade.classList.add("open");
      });
      line.appendChild(name);
      line.appendChild(button);
      list.appendChild(line);
    });
  }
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
      list.appendChild(rowButton(row.title, row.plain ? "" : existsLabel, "row", function () { post({ prizeId: row.id }); }));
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
    line.appendChild(name);
    if (meta) {
      const tag = document.createElement("span");
      tag.className = "meta";
      tag.textContent = meta;
      line.appendChild(tag);
    }
    button.appendChild(line);
    button.addEventListener("click", onClick);
    return button;
  }
}
</script>
</body>
</html>`;
}
