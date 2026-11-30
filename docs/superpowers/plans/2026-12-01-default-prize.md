# Default prize «Человек дня 🌟» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new chat starts on «Человек дня 🌟», an existing chat keeps its prizes, and a group with no prizes hears that default when the bot enters.

**Architecture:** `DEFAULT_TITLE` in `src/prize.ts` becomes the live default. Startup backfill in `migrate` keeps a separate «Пидор дня» title so a deploy does not insert, switch, or rename anything. `reviveDefaultPrize` and `ensureNewGroupPrize` follow `DEFAULT_TITLE`. The join tutorial is a `botEntered` route event: it selects whether any prize row exists, sends three lines, and inserts nothing.

**Tech Stack:** TypeScript, Node.js, grammY, Postgres, `node --import tsx --test --test-concurrency=1 test/*.test.ts`.

## Global Constraints

- The live default title is `Человек дня 🌟`. One space sits before the star. The star is U+1F31F and is part of the stored title. Its match key is `человек дня 🌟`. Typing `Человек дня` without the star is a different prize.
- A group with no prize rows gets that prize, set active, at the same moments that create the prize today: the first `/reg`, and `/play`, `/prize`, `/stats`, `/all`, `/total`, and `/me`.
- A group that already has any prize row keeps those rows. Startup does not insert «Человек дня 🌟», does not switch the active prize, and does not rename a row. The startup backfill that attaches a pick with no prize stays on the title «Пидор дня» and the match key `пидор дня`. Startup inserts «Пидор дня» only for a chat that has no prize row, or that still has a pick with no prize. It does not insert «Пидор дня» into a chat that already has a prize row and no prizeless pick. The active-prize backfill ignores a deleted row and does not replace an existing active prize. A chat with players and no prize row still receives «Пидор дня», active.
- When every prize in a group is deleted, the next `/play`, `/prize`, `/stats`, `/all`, `/total`, or `/me` brings «Человек дня 🌟» back, active. If that group already has a row whose match key is `человек дня 🌟`, that same row is cleared of its deletion and made active, and its wins count. Do not change `last_used_at` on that existing row. A deleted «Пидор дня» stays deleted. There is no second copy of «Человек дня 🌟». `/reg` does not bring a deleted prize back.
- `/rules` line 3 is exactly `3. Приз по умолчанию — «Человек дня 🌟». Создать другой приз: /prize`. The rest of `/rules` stays. `/rules` is the same text in every chat. Do not change `/help` or `/start`.
- When the bot enters a group or a supergroup from outside (`left` or `kicked` to `creator`, `administrator`, `member`, or `restricted`), and that group has no prize rows, it sends the three tutorial lines and inserts no prize. A group that already has a prize row, including a deleted one, gets no tutorial. Entering again after removal, while the group still has no prize rows, sends the tutorial again. A private chat, a channel, and a promotion while the bot is already inside send nothing. Maintenance sends nothing and saves nothing.
- The tutorial text is exactly these three lines:

```
Приз по умолчанию — «Человек дня 🌟».
Создать другой приз: /prize
Дальше: /reg, затем /play. Правила: /rules
```

- This change adds no picture and no skit. Every prize, including «Человек дня 🌟», keeps today's skit and the reveal `{title} — {name}`. Do not rename a stored «Пидор дня». Do not refuse a title a group types.
- The first `/reg` still answers `Вы в игре.` The second `/reg` still answers `Эй, ты уже в игре!`
- Update `docs/state.md` in the same task as the behavior it describes. Task 2 also updates `README.md` and `bot-description.md`. The picture for «Пидор дня» stays gone: do not add one.
- Commit as the git config user. Do not set git config. Do not pass `--author`. Do not add a `Co-authored-by` trailer. Do not push. After `git commit`, if `git log -1 --format=%B` contains `Co-authored-by`, replace that unpushed commit:

```bash
git add <files>
TREE=$(git write-tree)
PARENT=$(git rev-parse 'HEAD^')
NAME=$(git config --get user.name)
EMAIL=$(git config --get user.email)
NEW=$(GIT_AUTHOR_NAME="$NAME" GIT_AUTHOR_EMAIL="$EMAIL" GIT_COMMITTER_NAME="$NAME" GIT_COMMITTER_EMAIL="$EMAIL" git commit-tree "$TREE" -p "$PARENT" -m "<message>")
git reset --soft "$NEW"
```

Use `HEAD^` only for that replacement. Read `git log -1 --format=%B` afterward and confirm the trailer is absent.

## File structure

- `src/prize.ts` — `DEFAULT_TITLE` is the live default. `matchKey` is unchanged.
- `src/db.ts` — `migrate` binds the backfill title. `ensureNewGroupPrize`, `ensureActivePrize`, and `reviveDefaultPrize` keep using `DEFAULT_TITLE`. Task 2 adds `hasPrizeRow`.
- `src/copy.ts` — `/rules` line 3, then the tutorial string.
- `src/game.ts` — Task 2 adds `botEntered`. Command flow stays.
- `src/route.ts` — Task 2 adds the `botEntered` event and `enteredFromOutside`.
- `src/telegram.ts` — Task 2 handles `my_chat_member` through that event. Maintenance still goes through `dispatch` and does not touch the pool.
- Tests next to those modules. Docs: `docs/state.md`, `README.md`, `bot-description.md`.

---

### Task 1: Live default title

**Files:**
- Modify: `src/prize.ts`
- Modify: `src/copy.ts`
- Modify: `src/db.ts`
- Modify: `test/prize.test.ts`
- Modify: `test/copy.test.ts`
- Modify: `test/db.test.ts`
- Modify: `test/game.test.ts`
- Modify: `docs/state.md`

**Interfaces:**
- Consumes: `matchKey`, `displayTitle`, `ensureNewGroupPrize`, `reviveDefaultPrize`, `ensureActivePrize`, `activateTitle`, `migrate`
- Produces: `DEFAULT_TITLE = "Человек дня 🌟"`. `matchKey(DEFAULT_TITLE)` is `человек дня 🌟`. `migrate` still writes title `Пидор дня` and match key `пидор дня` for the backfill only. `reviveDefaultPrize` and `ensureNewGroupPrize` create or restore `DEFAULT_TITLE`.

- [ ] **Step 1: Write the failing tests**

In `test/prize.test.ts`, import `DEFAULT_TITLE` and add:

```ts
test("the default title keeps the star in its match key", () => {
  assert.equal(DEFAULT_TITLE, "Человек дня 🌟");
  assert.equal(matchKey(DEFAULT_TITLE), "человек дня 🌟");
  assert.notEqual(matchKey("Человек дня"), matchKey(DEFAULT_TITLE));
  assert.equal(matchKey(displayTitle("  ЧЕЛОВЕК   ДНЯ 🌟 ")), "человек дня 🌟");
});
```

Leave the existing `Пидор дня` match-key assertions in place. They are about case and spaces, not the default.

In `test/copy.test.ts`, change only rules line 3 to:

```ts
"3. Приз по умолчанию — «Человек дня 🌟». Создать другой приз: /prize",
```

Leave the `resultLine("Пидор дня", ...)` assertion. That helper is not the default.

In `test/db.test.ts`, add these tests. Import `DEFAULT_TITLE` from `../src/prize.js` if you assert through it; the strings below are the ones to assert.

```ts
test("startup does not insert Человек дня 🌟 into a group that already has Пидор дня", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const saved = await activateTitle(pool, chatId, "Пидор дня");
  if (!saved.ok) throw new Error("create failed");
  const before = await pool.query<{ title: string; match_key: string }>(
    `SELECT title, match_key FROM prizes WHERE chat_id = $1 ORDER BY title`,
    [chatId],
  );

  await migrate(pool);

  const after = await pool.query<{ title: string; match_key: string }>(
    `SELECT title, match_key FROM prizes WHERE chat_id = $1 ORDER BY title`,
    [chatId],
  );
  assert.deepEqual(after.rows, before.rows);
  assert.deepEqual(after.rows, [{ title: "Пидор дня", match_key: "пидор дня" }]);
  assert.equal((await getActivePrize(pool, chatId))?.id, saved.id);
});

test("reviving after Пидор дня was the last prize inserts Человек дня 🌟 and leaves Пидор дня deleted", async () => {
  const chatId = randomUUID();
  await registerPlayer(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const old = await activateTitle(pool, chatId, "Пидор дня");
  if (!old.ok) throw new Error("create failed");
  assert.equal(await tryRecordWin(pool, chatId, old.id, "2026-11-24", "1"), "recorded");
  await deletePrize(pool, chatId, old.id);

  await reviveDefaultPrize(pool, chatId);

  const active = await getActivePrize(pool, chatId);
  if (!active) throw new Error("missing prize");
  assert.equal(active.title, "Человек дня 🌟");
  assert.notEqual(active.id, old.id);
  assert.equal((await countWins(pool, chatId, { prizeId: active.id })).size, 0);
  const hidden = await findPrizeByKey(pool, chatId, "пидор дня");
  assert.equal(hidden?.id, old.id);
  assert.equal(hidden?.deleted, true);
  assert.equal((await countWins(pool, chatId)).size, 0);
});
```

`countWins` and `findPrizeByKey` are already imported in `test/db.test.ts`. Add any import this test needs. Do not change the test named `existing wins migrate onto Пидор дня`. Its title assertions stay `Пидор дня`.

Update every other `test/db.test.ts` assertion that expects the prize created by `ensureActivePrize` or `ensureNewGroupPrize` to say `Человек дня 🌟` and match key `человек дня 🌟`:

- `a group id change moves prizes and wins with the players`: sorted titles become `["Кот", "Человек дня 🌟"]`.
- `deleting a prize keeps the row...`: deleted title, restored title, and `findPrizeByKey` use `Человек дня 🌟` / `человек дня 🌟`. The typed restore is `  человек   дня 🌟 `. The stored title stays `Человек дня 🌟`.
- `deleting a prize that is not active leaves the active prize`: deleted title is `Человек дня 🌟`.
- `a new group gets one default prize...`: `first.title` is `Человек дня 🌟`.
- `reviving brings back the same default prize...`: the restored list title is `Человек дня 🌟`. The second half looks up `человек дня 🌟`, not `пидор дня`. Same id and `last_used_at` assertions stay.
- `activatePrize restores a deleted prize...`: title is `Человек дня 🌟`, key is `человек дня 🌟`.

In `test/game.test.ts`, the prize created by `register` is the live default. Replace the display title `Пидор дня` in those existing assertions with `Человек дня 🌟`. Also retarget the typed text that is meant to select that same row:

- `await prizeCommand(pool, alex, "пидор   дня", "pickwinner_bot")` becomes `await prizeCommand(pool, alex, "человек   дня 🌟", "pickwinner_bot")`, and the following all-time header is `Топ-10 за всё время — Человек дня 🌟:`. Alex's one win stays on that row.
- `await prizeCommand(pool, alex, "пидор дня", "pickwinner_bot")` in the delete-while-others-remain test becomes `"человек дня 🌟"`, and the reply is `Активный приз: Человек дня 🌟`.
- `await prizeCommand(pool, alex, "  ПИДОР   ДНЯ ", "pickwinner_bot")` becomes `"  ЧЕЛОВЕК   ДНЯ 🌟 "`, and the reply is `Активный приз: Человек дня 🌟`.
- The menu button `2. Пидор дня` becomes `2. Человек дня 🌟`.
- Rename the two tests that say they bring `Пидор дня` back so they say `Человек дня 🌟`. Their same-id assertions stay.

Add this game test:

```ts
test("Человек дня without the star is a second prize", async () => {
  const chatId = randomUUID();
  const alex = { chatId, userId: "1", username: "alex", firstName: "Alex" };
  await register(pool, alex);
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  assert.equal(day.title, "Человек дня 🌟");
  assert.deepEqual(
    await prizeCommand(pool, alex, "Человек дня", "pickwinner_bot"),
    textReply("Активный приз: Человек дня"),
  );
  const stored = await pool.query<{ title: string; deleted_at: Date | null }>(
    `SELECT title, deleted_at FROM prizes WHERE id = $1`,
    [day.id],
  );
  assert.equal(stored.rows[0]?.title, "Человек дня 🌟");
  assert.equal(stored.rows[0]?.deleted_at, null);
  assert.equal((await listPrizes(pool, chatId)).some((prize) => prize.title === "Человек дня"), true);
});
```

Do not change `test/scripts.test.ts`, `test/deliver.test.ts`, `test/stats.test.ts`, or `test/telegram.test.ts`. Those pass `Пидор дня` as an ordinary title.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --import tsx --test --test-concurrency=1 test/prize.test.ts test/copy.test.ts test/db.test.ts test/game.test.ts`

Expected: FAIL because `DEFAULT_TITLE` is still `Пидор дня` and rules line 3 still says `Сменить приз`. The migrate test `existing wins migrate onto Пидор дня` still passes.

- [ ] **Step 3: Write the minimal implementation**

In `src/prize.ts`:

```ts
export const DEFAULT_TITLE = "Человек дня 🌟";
```

In `src/copy.ts`, rules line 3:

```ts
"3. Приз по умолчанию — «Человек дня 🌟». Создать другой приз: /prize",
```

In `src/db.ts`, keep `const defaultKey = matchKey(DEFAULT_TITLE);` for `ensureActivePrize` and `reviveDefaultPrize`. Add next to it:

```ts
const backfillTitle = "Пидор дня";
const backfillKey = matchKey(backfillTitle);
```

In `migrate`, the three backfill parameter lists use `backfillTitle` and `backfillKey` instead of `DEFAULT_TITLE` and `defaultKey`. Do not change the SQL text. Do not change `ensureActivePrize` or `reviveDefaultPrize` except that they already read `DEFAULT_TITLE` and `defaultKey`.

Leave the `if (current)` insert inside `ensureActivePrize` as it is.

In `docs/state.md`:

- The opening status line still says `2026-12-01-default-prize-design.md` is approved and not built.
- In Has, `The default is «Пидор дня».` becomes `The default is «Человек дня 🌟».`
- The sentence that brings the same «Пидор дня» back becomes: deleting the last live prize stays deleted until the next `/play`, `/prize`, `/stats`, `/all`, `/total`, or `/me`, which brings «Человек дня 🌟» back, active. If that row was already stored, that same row comes back and its wins count. A deleted «Пидор дня» stays deleted. `/reg` does not bring a deleted prize back.
- Planned keeps only the unbuilt tutorial: when the bot enters a group or a supergroup that has no prize rows, it says the default is «Человек дня 🌟» and that `/prize` creates another prize. A group that already has a prize row gets no message. Link the same spec. Do not describe the new default, the revive, or `/rules` as still planned.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test`

Expected: all tests pass, including `existing wins migrate onto Пидор дня`.

- [ ] **Step 5: Commit**

```bash
git add src/prize.ts src/copy.ts src/db.ts test/prize.test.ts test/copy.test.ts test/db.test.ts test/game.test.ts docs/state.md
git commit -m "$(cat <<'EOF'
feat: start a new chat on Человек дня

EOF
)"
```

Then strip a `Co-authored-by` trailer if the commit has one, using the procedure in Global Constraints. Message stays `feat: start a new chat on Человек дня`. Do not push.

---

### Task 2: Join tutorial and the docs that close the spec

**Files:**
- Modify: `src/copy.ts`
- Modify: `src/db.ts`
- Modify: `src/game.ts`
- Modify: `src/route.ts`
- Modify: `src/telegram.ts`
- Modify: `test/copy.test.ts`
- Modify: `test/game.test.ts`
- Modify: `test/route.test.ts`
- Modify: `test/telegram.test.ts`
- Modify: `docs/state.md`
- Modify: `README.md`
- Modify: `bot-description.md`

**Interfaces:**
- Consumes: `DEFAULT_TITLE` from Task 1. `dispatch` already returns null for a non-command while `maintenance` is true, before it calls deps. `isGroupChat` is true only for `group` and `supergroup`. `textReply` builds `{ kind: "text", text }`.
- Produces:
  - `hasPrizeRow(pool, chatId): Promise<boolean>` — true when any `prizes` row exists for the chat, including `deleted_at` set. It does not insert.
  - `botEntered(pool, chatId): Promise<Reply | null>` — `textReply(ru.defaultPrizeWelcome)` when `hasPrizeRow` is false, otherwise null. It does not insert.
  - `enteredFromOutside(oldStatus, newStatus): boolean` — true only when `oldStatus` is `left` or `kicked` and `newStatus` is `creator`, `administrator`, `member`, or `restricted`.
  - `RouteEvent` variant `{ kind: "botEntered"; chatType: string; chatId: string; oldStatus: string; newStatus: string }`
  - `RouteDeps.botEntered: (chatId: string) => Promise<Reply | null>`
  - `ru.defaultPrizeWelcome` is the three tutorial lines joined by `\n`.

- [ ] **Step 1: Write the failing tests**

In `test/copy.test.ts`, assert:

```ts
assert.equal(
  ru.defaultPrizeWelcome,
  [
    "Приз по умолчанию — «Человек дня 🌟».",
    "Создать другой приз: /prize",
    "Дальше: /reg, затем /play. Правила: /rules",
  ].join("\n"),
);
```

In `test/game.test.ts`, import `botEntered` from `../src/game.js` and add:

```ts
test("the bot entering a group with no prize rows sends the tutorial and inserts nothing", async () => {
  const chatId = randomUUID();
  const welcome = [
    "Приз по умолчанию — «Человек дня 🌟».",
    "Создать другой приз: /prize",
    "Дальше: /reg, затем /play. Правила: /rules",
  ].join("\n");
  assert.deepEqual(await botEntered(pool, chatId), textReply(welcome));
  const count = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM prizes WHERE chat_id = $1`, [chatId]);
  assert.equal(count.rows[0]?.n, 0);
  assert.deepEqual(await register(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" }), textReply("Вы в игре."));
  assert.equal((await getActivePrize(pool, chatId))?.title, "Человек дня 🌟");
  assert.deepEqual(
    await register(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" }),
    textReply("Эй, ты уже в игре!"),
  );
});

test("a deleted prize row suppresses the tutorial and inserts nothing", async () => {
  const chatId = randomUUID();
  await register(pool, { chatId, userId: "1", username: "alex", firstName: "Alex" });
  const day = await getActivePrize(pool, chatId);
  if (!day) throw new Error("missing prize");
  await deletePrize(pool, chatId, day.id);
  assert.equal(await botEntered(pool, chatId), null);
  const count = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM prizes WHERE chat_id = $1`, [chatId]);
  assert.equal(count.rows[0]?.n, 1);
});
```

`deletePrize` is already imported in `test/game.test.ts`.

In `test/route.test.ts`, extend `spies()` with `botEntered` that pushes `"botEntered"` and returns `textReply("welcome")`. Add:

```ts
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
```

Import `enteredFromOutside` from `../src/route.js` at the top of `test/route.test.ts` with the other route imports. Do not use a dynamic import.

In `test/telegram.test.ts`, add a non-maintenance bot helper whose pool records SQL and fails the test on `insert`, `update`, or `delete`. Use it for:

- `left` → `member` in a `supergroup`, `rowCount: 0`: one `sendMessage` with the three tutorial lines, and the only SQL is a `select` from `prizes`.
- The same update a second time: a second message. Re-entry sends the tutorial again.
- `left` → `administrator` in a `group`, `rowCount: 0`: the same three lines.
- `rowCount: 1`: no message.
- `member` → `administrator`: no message and no query.
- chat type `private` and chat type `channel`: no message and no query.
- maintenance, using the existing `maintenanceBot()` pool that throws on any query: a `my_chat_member` update from `left` to `member` sends nothing.

A `my_chat_member` update shaped like this is enough. The tests already cast updates with `as never`.

```ts
{
  update_id: 40,
  my_chat_member: {
    chat: { id: -100, type: "supergroup", title: "Group" },
    from: { id: 5, is_bot: false, first_name: "Alex" },
    date: 0,
    old_chat_member: { status: "left", user: { id: 1, is_bot: true, first_name: "Bot" } },
    new_chat_member: { status: "member", user: { id: 1, is_bot: true, first_name: "Bot" } },
  },
}
```

Set `bot.botInfo` the same way `maintenanceBot` does, and capture `sendMessage` the same way.

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `node --import tsx --test --test-concurrency=1 test/copy.test.ts test/route.test.ts test/game.test.ts test/telegram.test.ts`

Expected: FAIL because `ru.defaultPrizeWelcome`, `botEntered`, and `enteredFromOutside` are missing.

- [ ] **Step 3: Write the minimal implementation**

In `src/copy.ts`, add to `ru`:

```ts
defaultPrizeWelcome: [
  "Приз по умолчанию — «Человек дня 🌟».",
  "Создать другой приз: /prize",
  "Дальше: /reg, затем /play. Правила: /rules",
].join("\n"),
```

In `src/db.ts`:

```ts
export async function hasPrizeRow(pool: pg.Pool, chatId: string): Promise<boolean> {
  const existing = await pool.query(`SELECT 1 FROM prizes WHERE chat_id = $1 LIMIT 1`, [chatId]);
  return (existing.rowCount ?? 0) > 0;
}
```

`ensureNewGroupPrize` may call `hasPrizeRow` instead of its own select. The behavior stays: any row, including a deleted one, returns without creating a prize.

In `src/game.ts`:

```ts
export async function botEntered(pool: Pool, chatId: string): Promise<Reply | null> {
  if (await hasPrizeRow(pool, chatId)) return null;
  return textReply(ru.defaultPrizeWelcome);
}
```

In `src/route.ts`, add `enteredFromOutside`, the event variant, and `botEntered` on `RouteDeps`. Handle `botEntered` before the leave/join branch. Outside a group, return null without calling deps. Inside a group, call deps only when `enteredFromOutside` is true, and return that reply.

```ts
const outside = new Set(["left", "kicked"]);
const inside = new Set(["creator", "administrator", "member", "restricted"]);

export function enteredFromOutside(oldStatus: string, newStatus: string): boolean {
  return outside.has(oldStatus) && inside.has(newStatus);
}
```

Do not treat `botEntered` as a command. `dispatch` already skips non-commands during maintenance.

In `src/telegram.ts`, replace the empty `my_chat_member` handler with one that uses the existing `reply` helper and `handle`:

```ts
bot.on("my_chat_member", async (ctx) => {
  await reply(ctx, deps, "bot-entered", async () => {
    if (!ctx.chat || !ctx.myChatMember) return null;
    return handle(
      {
        kind: "botEntered",
        chatType: ctx.chat.type,
        chatId: String(ctx.chat.id),
        oldStatus: ctx.myChatMember.old_chat_member.status,
        newStatus: ctx.myChatMember.new_chat_member.status,
      },
      String(ctx.chat.id),
    );
  });
});
```

Add `botEntered: (chatId) => botEntered(deps.pool, chatId)` to `routeDeps`. Import `botEntered` from `./game.js` next to the other game functions. The name collides with the dep method. Import the game function under an alias if you need both names:

```ts
import { botEntered as announceDefaultPrize } from "./game.js";
```

Removing the bot still keeps the saved rows. This handler does not delete them.

In `docs/state.md`:

- Say `2026-12-01-default-prize-design.md` is built.
- Add a Has bullet a player would notice: when the bot enters a group or a supergroup from outside and that group has no prize rows, it sends the three tutorial lines, creates no prize, and the first `/reg` still answers `Вы в игре.` A group that already has a prize row, including a deleted one, gets no tutorial. Entering again after removal, while the group still has no prize rows, sends it again. A private chat, a channel, a later promotion, and maintenance send nothing.
- Remove the planned bullet for this spec. Leave the other planned bullets.
- Do not add a picture or a new skit.

In `README.md`, the default prize sentence names «Человек дня 🌟».

In `bot-description.md`, the default prize sentence names «Человек дня 🌟».

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test`

Expected: all tests pass. Test output has no new warnings. The existing `postgres idle client error connection reset` line from the pool test may still appear; do not add more noise.

- [ ] **Step 5: Commit**

```bash
git add src/copy.ts src/db.ts src/game.ts src/route.ts src/telegram.ts test/copy.test.ts test/game.test.ts test/route.test.ts test/telegram.test.ts docs/state.md README.md bot-description.md
git commit -m "$(cat <<'EOF'
feat: announce the default prize when the bot joins

EOF
)"
```

Then strip a `Co-authored-by` trailer if the commit has one, using the procedure in Global Constraints. Do not push.
