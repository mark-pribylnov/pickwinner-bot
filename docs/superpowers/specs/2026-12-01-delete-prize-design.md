# Delete a prize

Approved. Not built. `docs/state.md` says what is live. This spec is deleting a prize.

## Intent

A registered player can remove a junk prize from the group. The prize row and its wins stay stored. While it is deleted, those wins leave the stats. Typing that same title again brings the same prize back, and the wins count again.

Any registered player may delete. Being the group creator adds nothing. There is no grant list.

## What the player sees

`/pwprize` keeps `Найти или создать` and adds a link under it, `Все призы`. Both open the same Mini App, `prize`. BotFather does not get a second app. `Найти или создать` stays the full-height find screen. `Все призы` opens a list of every live prize.

The list heading is `Все призы`. There is no subtitle and no text field. Each row is the prize title on the left and a trash icon on the right. The title is not a control. The icon is `docs/superpowers/specs/assets/trash-ff3b30.png`, drawn at 22px. Its red is `#ff3b30` on a transparent background. The row lines, the page colors, and the light and dark theme stay the ones from `2026-11-30-prize-screen-theme-design.md`. The icon stays `#ff3b30` in both themes.

Tapping the icon opens a sheet over the dimmed list. The sheet asks `Удалить приз «{title}»?` and then says `Этот приз будет также удалён из статистики.` `Назад` closes the sheet and sends nothing. `Удалить` is `#ff3b30` with white text in both themes. `Назад` uses the theme's search-field color. Tapping another icon while the sheet is open switches the sheet to that prize.

`Удалить` deletes that prize. The sheet closes, the row disappears, and the list stays open. The group sees `Приз удалён: {title}`. The message does not say who deleted it.

The find screen stays the search and create screen. A deleted prize does not appear in a partial search, in the recent eight, or on this list.

## Who may delete

The sender must be registered. Otherwise the screen shows `Сначала зарегистрируйтесь: /pwreg` and no list. The same line is the answer for an unregistered `/pwprize`.

Maintenance saves nothing. The list shows the maintenance line and no rows. A delete during maintenance saves nothing and returns that line.

## What is stored

`prizes` gains `deleted_at timestamptz`. Startup adds the column if it is missing, the same way the other prize columns are added. Null means the prize is live. A timestamp means it is deleted. The row stays. The win rows in `picks` stay. The unique key stays `(chat_id, match_key)`, so a group still has one row per title.

A delete sets `deleted_at` to the current time. It does not change `last_used_at`. It does not remove win rows. Boards count wins only for prizes whose `deleted_at` is null. `/pwstats`, `/pwall`, `/pwtotal`, and `/pwme` all follow that. Restoring the prize clears `deleted_at`, and those same win rows count again.

The delete and the active-prize change below commit together. A failed transaction leaves both as they were. The delete is saved before the group line. If Telegram rejects that line, the screen shows the usual short cause and the prize stays deleted.

A prize id from another group, or a prize that is already deleted, changes nothing. The screen shows `Этот приз недоступен.` The log records the group and the id. A second delete of the same prize gets that same line and does not post a second group message.

When the group id changes, the prize row moves as it does today, and `deleted_at` moves with it.

## The active prize

Deleting a prize that is not active leaves the active prize as it is.

Deleting the active prize while other live prizes remain clears the active prize. No other prize is chosen. `/pwprize` then answers:

```
Приз не выбран.
Последние призы:
```

The buttons are the live prizes, up to eight, newest first, then `Найти или создать`, then `Все призы`.

For a group that still has registered players, `/pw`, `/pwstats`, `/pwall`, and `/pwme` answer `Сначала выберите приз: /pwprize` and show no numbers. An unregistered `/pw` still answers `Сначала зарегистрируйтесь: /pwreg`. A group with nobody registered still answers `Пока никто не зарегистрирован.` on the commands that already say that. `/pwtotal` still answers. Its numbers skip deleted prizes, and it does not choose an active prize.

Deleting the last live prize also clears the active prize. It does not bring a prize back inside the delete. The next `/pw`, `/pwprize`, `/pwstats`, `/pwall`, `/pwtotal`, or `/pwme` brings back the same «Пидор дня» before it answers: it clears `deleted_at` on that row, makes it active, and its old wins count again. There is no second copy. The command then continues with that prize active. `/pwprize` shows the usual active-prize menu. `/pwstats`, `/pwall`, `/pwtotal`, and `/pwme` count the restored wins. If that command is `/pw`, it then follows today's draw rules for that prize. An unregistered `/pw` still answers `Сначала зарегистрируйтесь: /pwreg` after the restore. Deleting «Пидор дня» while it is the only live prize therefore lasts until the next one of those commands. If the last deleted prize was some other title, that title stays deleted, and «Пидор дня» is the one that comes back.

`/pwreg` does not bring a deleted prize back. On a new group, the first `/pwreg` still creates «Пидор дня» and makes it active. A later `/pwreg` leaves the prizes and the active prize as they are.

## The same title again

`/pwprize` followed by a title uses the same match key as today. A live match becomes the active prize. A new key creates a prize and makes it active. A key that belongs to a deleted prize clears `deleted_at` on that same row, sets `last_used_at` to now, and makes it active. The stored display title stays. The reply is `Активный приз: {title}`.

On the find screen, a partial search lists live prizes only. When the typed title's match key is a deleted prize, the screen shows that one stored title, with no `уже есть` and no `новый`, and no create row. Capitals and surrounding spaces follow today's match rules. Tapping it restores the prize, closes the screen, and the group sees `Активный приз: {title}`.

## The link

`Найти или создать` keeps today's `startapp` value, the base64url of the group id. `Все призы` uses that same value with `all-` in front. The page opens the list when the parameter starts with `all-`. The server strips `all-` before it reads the group id. A parameter that is neither form fails the check with `Не удалось проверить запрос.`

The build adds one sentence to the prize-screen section of `docs/hosting.md`: `Все призы` is the button under `Найти или создать`, and it opens the list in the same Mini App.

## Later

These are backlog. This build does not add them.

- While a player types a prize name, deleted prizes are suggested, look different from live prizes, and have a restore control.
- The prize records who deleted it, and players can see that.

## What this build does not do

- A second Mini App, or a change to the BotFather menu.
- A change to `/pwrules`, `/help`, or the command list.
- Stats for a chosen interval, or a roster per prize.
- A grant from the group creator. Creator status is not read.
- A record of who deleted a prize.
- Deleted prizes inside a partial search.
- Removing the prize row or its win rows.

## Tests

- A registered player deletes a live prize. The row and its wins stay. The boards and `/pwtotal` skip those wins. The group line is `Приз удалён: {title}`.
- The list page has the heading `Все призы`, no subtitle, the trash icon on each row, and the sheet text `Удалить приз «{title}»?` plus `Этот приз будет также удалён из статистики.` `Назад` sends no delete.
- An unregistered player gets `Сначала зарегистрируйтесь: /pwreg`. Maintenance saves nothing.
- Deleting a prize that is not active leaves the active prize.
- Deleting the active prize while others remain leaves none active. `/pw`, `/pwstats`, `/pwall`, and `/pwme` say `Сначала выберите приз: /pwprize`. `/pwtotal` still answers and skips the deleted wins. `/pwprize` shows `Приз не выбран.`
- Deleting the last live prize does not restore it. The next `/pw` brings back the same «Пидор дня», its wins count, and the draw can run.
- `/pwprize` with a deleted title, and the exact row on the find screen, restore that same row. A partial search does not list it.
- A prize id from another group, and a second delete, get `Этот приз недоступен.`
- `/pwreg` on a new group still creates «Пидор дня». `/pwreg` does not clear `deleted_at`.
- The list and the sheet follow the light and dark theme. The icon and `Удалить` stay `#ff3b30`.
