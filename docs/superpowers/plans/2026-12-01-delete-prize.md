# Delete a prize Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A registered player can hide a prize from the group list and the stats, and the same title brings that same prize and its wins back.

**Architecture:** `prizes.deleted_at` marks a prize deleted without removing the row or its `picks`. Live lists and win counts require `deleted_at IS NULL`. Deleting the active prize clears `active_prizes` in the same transaction. Commands that need a prize revive «Пидор дня» only when every stored prize is deleted. `/pwreg` creates «Пидор дня» only when the group has no prize rows. The existing prize Mini App opens the list when `start_param` begins with `all-`.

**Tech Stack:** TypeScript, Node.js 22, grammY, Postgres, Node's built-in test runner, the prize page HTML string in `src/prize-screen.ts`.

## Global Constraints

- Any registered player may delete. Creator status is not read. There is no grant list.
- The prize row and its win rows stay. A delete sets `deleted_at` and does not change `last_used_at`.
- Null `deleted_at` means live. A timestamp means deleted. The unique key stays `(chat_id, match_key)`.
- Boards and `/pwtotal` count wins only for prizes whose `deleted_at` is null.
- The delete and the active-prize clear commit together. The delete is saved before the group line `Приз удалён: {title}`. The line does not name the deleter. If Telegram rejects the line, the screen shows the usual short cause and the prize stays deleted.
- A prize id from another group, or a prize that is already deleted, changes nothing. The screen shows `Этот приз недоступен.` The log records the group and the id. A second delete does not post again.
- Deleting a prize that is not active leaves the active prize. Deleting the active prize clears it and chooses no other prize.
- While other live prizes remain and none is active, `/pwprize` answers `Приз не выбран.` then `Последние призы:`, with the live prizes (up to eight, newest first), then `Найти или создать`, then `Все призы`. `/pw`, `/pwstats`, `/pwall`, and `/pwme` answer `Сначала выберите приз: /pwprize` and show no numbers when the group still has a registered player. `/pwtotal` still answers and does not choose an active prize.
- Deleting the last live prize does not revive it inside the delete. The next `/pw`, `/pwprize`, `/pwstats`, `/pwall`, `/pwtotal`, or `/pwme` clears `deleted_at` on the same «Пидор дня» row, makes it active, and its old wins count. There is no second copy. Another last-deleted title stays deleted until a player names it.
- An unregistered `/pw` still answers `Сначала зарегистрируйтесь: /pwreg` after that revive. A group with nobody registered still answers `Пока никто не зарегистрирован.` on the commands that already say that.
- `/pwreg` does not clear `deleted_at`. On a new group, the first `/pwreg` still creates «Пидор дня» and makes it active. A later `/pwreg` leaves prizes and the active prize as they are.
- `/pwprize` with a title uses today's match key. A deleted match clears `deleted_at` on that row, sets `last_used_at` to now, keeps the stored display title, makes it active, and replies `Активный приз: {title}`.
- A partial search lists live prizes only. An exact deleted match shows that one stored title, with no `уже есть`, no `новый`, and no create row.
- `Найти или создать` keeps today's `startapp` value. `Все призы` uses that value with `all-` in front. The page opens the list when the parameter starts with `all-`. The server strips `all-` before it reads the group id. Any other form fails with `Не удалось проверить запрос.`
- The list heading is `Все призы`. No subtitle and no text field. Each row is the title and `docs/superpowers/specs/assets/trash-ff3b30.png` at 22px. The icon stays `#ff3b30` in both themes. Row lines, page colors, and light and dark theme stay the ones from `2026-11-30-prize-screen-theme-design.md`.
- The sheet asks `Удалить приз «{title}»?` and says `Этот приз будет также удалён из статистики.` `Назад` closes the sheet and sends nothing. `Удалить` is `#ff3b30` with white text in both themes. `Назад` uses the theme's search-field color. Tapping another icon switches the sheet to that prize. After a delete the sheet closes, the row disappears, and the list stays open.
- An unregistered player sees `Сначала зарегистрируйтесь: /pwreg` and no list. Maintenance saves nothing and shows the maintenance line with no rows.
- When the group id changes, the prize row moves as it does today and `deleted_at` moves with it.
- This build does not add a second Mini App, a BotFather menu change, `/pwrules` or `/help` changes, a record of who deleted a prize, deleted prizes inside a partial search, or removal of the prize row or its wins.
- `docs/hosting.md` gains one sentence in the prize-screen section: `Все призы` is the button under `Найти или создать`, and it opens the list in the same Mini App.
- `docs/state.md` moves this behavior out of planned in the same change.

---

### Task 1: Copy, start param, and list link

**Files:**
- Modify: `src/copy.ts`
- Modify: `src/prize.ts`
- Test: `test/copy.test.ts`
- Test: `test/prize.test.ts`

**Interfaces:**
- Consumes: `prizeToken`, `chatIdFromToken`, `prizeLink`, `verifyInitData`
- Produces:
  - `ru.choosePrize` = `Сначала выберите приз: /pwprize`
  - `ru.allPrizes` = `Все призы`
  - `ru.noPrizeChosen` = `Приз не выбран.`
  - `ru.back` = `Назад`
  - `ru.deletePrize` = `Удалить`
  - `ru.deletePrizeNote` = `Этот приз будет также удалён из статистики.`
  - `deletedPrizeLine(title: string): string` → `Приз удалён: ${title}`
  - `deletePrizeQuestion(title: string): string` → `Удалить приз «${title}»?`
  - `noPrizeMenuText(): string` → `Приз не выбран.\nПоследние призы:`
  - `prizeListLink(username: string, chatId: string): string`
  - `chatIdFromStartParam(start: string): string | null` strips one leading `all-`, then uses `chatIdFromToken`
  - `verifyInitData` keeps returning `{ userId, chatId }` and accepts `all-` plus the group token

- [ ] **Step 1: Write the failing copy and token tests**

Add the new strings to `test/copy.test.ts` inside `russian copy matches the spec`. Add `deletedPrizeLine`, `deletePrizeQuestion`, and `noPrizeMenuText` assertions.

Add `test/prize.test.ts` coverage: `prizeListLink` is `https://t.me/{username}/prize?startapp=all-{token}` with no `mode=compact`. `chatIdFromStartParam` accepts the raw token and `all-` plus that token. `all-@@@` and `nope` return null. `verifyInitData` accepts a signed `start_param` of `all-` plus the token and still returns `{ userId, chatId }`.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --import tsx --test --test-concurrency=1 test/copy.test.ts test/prize.test.ts`

Expected: FAIL because the new exports are missing.

- [ ] **Step 3: Implement the copy and the start param**

- [ ] **Step 4: Re-run those tests**

Expected: PASS

### Task 2: Stored delete and win counts

**Files:**
- Modify: `src/db.ts`
- Test: `test/db.test.ts`

**Interfaces:**
- Consumes: `withTransaction`, `ensureActivePrize`, `activateTitle`, `activatePrize`, `countWins`, `listPrizes`, `migrateChat`
- Produces:
  - `deletePrize(pool, chatId, prizeId): Promise<{ status: "missing" } | { status: "deleted"; title: string }>`
  - `ensureNewGroupPrize(pool, chatId): Promise<void>` creates «Пидор дня» only when the group has zero prize rows
  - `reviveDefaultPrize(pool, chatId): Promise<void>` when at least one prize row exists and none are live, clears `deleted_at` on the «Пидор дня» row (inserting that row only when that match key is absent) and makes it active, without changing `last_used_at` on an existing row
  - `findPrizeByKey(pool, chatId, key): Promise<{ id: string; title: string; deleted: boolean } | null>`
  - `listPrizes` and `getActivePrize` return live prizes only
  - `countWins` joins `prizes` and keeps rows with `deleted_at IS NULL`
  - `activateTitle` sets `deleted_at` to null on conflict and keeps the stored title
  - `activatePrize` clears `deleted_at` when that group's prize is deleted, then makes it active

- [ ] **Step 1: Write failing db tests**

Cover: column exists after `migrate`; a delete keeps the row and its picks, sets `deleted_at`, leaves `last_used_at`, removes the active row only when that prize was active, and `countWins` skips those picks until `activateTitle` clears `deleted_at`; a second delete and a foreign chat id return `missing` and do not change the row; `ensureNewGroupPrize` does not clear `deleted_at`; `reviveDefaultPrize` restores the same default id and leaves another deleted title deleted; `migrateChat` moves `deleted_at` with the row.

- [ ] **Step 2: Run `node --import tsx --test --test-concurrency=1 --test-name-pattern "deleted|revive|new group" test/db.test.ts` and confirm FAIL**

- [ ] **Step 3: Implement the db functions**

Startup adds `deleted_at timestamptz` with `ALTER TABLE prizes ADD COLUMN IF NOT EXISTS deleted_at timestamptz`. Include the column on the `CREATE TABLE` for new databases too.

- [ ] **Step 4: Re-run `test/db.test.ts`**

Expected: PASS

### Task 3: Commands and the prize menu

**Files:**
- Modify: `src/game.ts`
- Test: `test/game.test.ts`

**Interfaces:**
- Consumes: Task 1 copy and links, Task 2 db functions
- Produces: the command behavior in Global Constraints. `showPrizes` must not call `ensureActivePrize` when live prizes remain and none is active.

- [ ] **Step 1: Write failing game tests for the spec list**

Include the menu assertion update: `Найти или создать` stays the full-height link, and `Все призы` is the link under it (`startapp=all-`).

- [ ] **Step 2: Run the new game tests and confirm FAIL**

- [ ] **Step 3: Implement `game.ts`**

`register` calls `ensureNewGroupPrize` instead of `ensureActivePrize`.

`/pw`, `/pwstats`, `/pwall`, `/pwtotal`, and `/pwme` call `reviveDefaultPrize` before they answer. `/pwprize` does too, before the registration check. `ensureNewGroupPrize` still runs for a registered empty group on the bare menu, and for `/pw` and the stat commands, so a group with no prize rows still gets «Пидор дня» the way it does today. It does not run for an unregistered `/pwprize`.

- [ ] **Step 4: Re-run `test/game.test.ts`**

Expected: PASS

### Task 4: List page and delete request

**Files:**
- Modify: `src/prize-screen.ts`
- Test: `test/prize-screen.test.ts`

**Interfaces:**
- Consumes: `deletePrize`, `findPrizeByKey`, `listPrizes`, `deletedPrizeLine`, `deletePrizeQuestion`
- Produces: `prizeApi` accepts `list: true` and `deleteId`. The page reads `start_param`, and a value that starts with `all-` renders the list.

- [ ] **Step 1: Write failing screen tests**

A registered delete keeps the row and the picks, skips them in `countWins`, posts `Приз удалён: {title}`, and returns the remaining live rows with `close: false`. `Назад` is not a request. An unregistered caller and maintenance do not write. A foreign id and a second delete return `Этот приз недоступен.` and the second delete does not post. A failed Telegram send leaves the prize deleted and returns the usual short cause. An exact deleted title is one plain row with the stored title and no create label. A partial query does not list it. The page source contains the heading `Все призы`, the sheet strings, the trash PNG bytes, 22px, `#ff3b30` for the icon and `Удалить`, white confirm text, and `var(--field)` for `Назад`. The back control does not call `fetch`.

- [ ] **Step 2: Run `test/prize-screen.test.ts` and confirm the new tests FAIL**

- [ ] **Step 3: Implement the API and the page**

Embed `docs/superpowers/specs/assets/trash-ff3b30.png` as a base64 data URI so the running page does not need the docs path at request time. A test reads that file and asserts the page contains its base64.

- [ ] **Step 4: Re-run `test/prize-screen.test.ts`**

Expected: PASS

### Task 5: Docs

**Files:**
- Modify: `docs/state.md`
- Modify: `docs/hosting.md`

- [ ] **Step 1: Mark the spec built in `docs/state.md`**

The player-facing delete, restore, and no-active-prize behavior goes under Has. Remove that entry from Planned. Leave the two undesigned backlog lines in Planned.

- [ ] **Step 2: Add the one hosting sentence**

In `## BotFather: prize screen`, after the sentence about `Найти или создать`, add: `Все призы` is the button under `Найти или создать`, and it opens the list in the same Mini App.

- [ ] **Step 3: Run the full suite**

Run: `npm test`

Expected: PASS, and the output has no errors or warnings.
