# Prizes

Approved. Not built. `docs/state.md` says what is live. This spec is the prize and draw work. Who may delete a prize, the app for every prize's stats, and boards for a chosen time range are named under Later and are not part of this build.

## Intent

A group draws once per Moscow day for the active prize. The prize starts as «Пидор дня». A registered player can switch the active prize, or add one the group names itself. Each prize has its own winner per Moscow day, its own year board, and its own all-time board. One extra board adds every prize together and says so.

## Goals

- Many prizes per group. One of them is active. `/pw` draws that prize.
- Each prize has at most one winner per Moscow day. A prize with no winner today can still be drawn after another prize was drawn today.
- One registered list for every prize.
- Every win stored as its own event: group, prize, person, Moscow date. Boards count those events.
- `/pwstats` and `/pwall` stay on the active prize. `/pwme` shows that prize and the combined total. `/pwtotal` is the combined all-time board. The chat does not list every prize.
- `/pwprize` switches the active prize. Recent prizes are buttons. Search and create happen on a full-height screen with one text field.
- The same pool of 20 skits for every prize, including «Пидор дня».
- An unexpected failure tells the group the cause in one short line and writes a trace to the log. Telegram's own error text stays out of the chat.

## Later

These are backlog. This build does not add their commands, screens, or rights.

- Interval boards. A week, a month, the current year, a chosen year, a chosen month, and any from–to range are filters on the same win events. The Moscow date on each event is the date those filters use.
- Who may add, switch, and delete. This build lets any registered player add and switch. The next spec names the main admin and how that admin grants delete rights. A group of 15 does not give delete to everyone.
- An app page that lists every prize, shows each prize's stats, and deletes a junk title such as `234llfa`. The screen in this spec only searches and creates.
- A roster per prize.

## Rules that stay

- `/pwreg` registers the sender once. A second `/pwreg` while they are registered answers `Эй, ты уже в игре!`. Leaving drops them from the draw and keeps their wins. Joining again requires `/pwreg`. The wins stay on the Telegram user id.
- The sender of `/pw` must be registered. The draw needs two registered players. The draw is even. The sender can win. Yesterday's winner can win again. A refusal does not spend the draw.
- The winner is saved before the announcement. Two `/pw` commands at the same moment for the same prize produce one winner. The database unique key is the lock.
- The game day is the Moscow date, UTC+3. It rolls at midnight Moscow. A year is the Moscow year.
- `/pwold` shows the imported Sublime all-time numbers and says they stay out of the Pickwinner stats. Those numbers are not win events and are not part of `/pwtotal`.
- A private chat or a channel gets `Эта игра только для групповых чатов.` for the group commands. `/pwrules`, `/start`, and `/help` still answer.
- Group privacy stays enabled. The bot is not made a group admin. It does not receive ordinary chat.
- `npm run dev` runs with `MAINTENANCE=1`. It saves nothing and answers every command with the maintenance line. The prize screen saves nothing and shows that same maintenance text.
- Each group has its own prizes, its own active prize, and its own wins.

## How a win is stored

A win is one row: the group, the prize, the person, and the Moscow date. The date column stays named `utc_date`. It already stores the Moscow game date. This work does not rename it.

Counts are queries over those rows.

- A prize's year count is that prize's rows in the current Moscow year.
- A prize's all-time count is that prize's rows on every date.
- The combined count is every prize's rows on every date for that person.
- A later week, month, or from–to range is a filter on `utc_date`. This build does not add those queries as commands.

`players.score` is not a board. New wins do not increment it. No player-facing path reads it. The imported Sublime columns stay, and only `/pwold` reads them.

A prize has a display title and a match key. The display title is the typed text with surrounding space removed and runs of space collapsed to one space. Capitals stay as typed. The match key is that title lowercased with Russian case rules. `ё` and `е` stay different. A hyphen and a space stay different. A group has one prize per match key.

The display title is at most 80 UTF-16 code units. A longer title is refused with `Название приза должно быть не длиннее 80 символов.` A title that is empty after trimming creates nothing.

The active prize is one prize id per group. Making a prize active, and recording a win for it, sets that prize's last-used time.

## The default prize

The default title is `Пидор дня`. Its match key is the lowercase of that title.

A group that already has players or wins gets that prize during migration. Every existing win row points at it. It starts active. The count of those rows is that prize's all-time board.

The default prize is created, and set active, on the first `/pwreg`. It is also created if it is missing when `/pw`, `/pwprize`, `/pwstats`, `/pwall`, `/pwtotal`, or `/pwme` runs. `/pwstats`, `/pwall`, and `/pwtotal` in a group with no players still answer `Пока никто не зарегистрирован.`

`/pw` works before anyone opens the prize screen.

## The draw

`/pw` draws the active prize for today's Moscow date.

The registered list is the same list as today. Sort the registered user ids the same way before the random index, so the draw stays deterministic under a fixed index.

If that prize already has a winner today, reply with the result line and do not insert another row. If it does not, pick one registered player, insert the win, then announce. A conflict on the unique key `(chat_id, prize_id, utc_date)` means the other command won. Reply with that winner's result line.

Switching the active prize does not draw. After a switch, `/pw` draws the prize that is now active. If that prize has no winner today, the draw runs. The same person can win more than one prize on the same day. Two prizes can both be drawn today.

A missing active prize is repaired by creating `Пидор дня` and making it active, then the command continues. This build has no delete, so a missing prize is a repair, not a player action.

When the group id changes, prizes, the active prize, and win rows move with the players and the existing pick rows.

## Commands

The menu keeps today's order and inserts the two new commands:

| Command | Menu line |
| --- | --- |
| `/pw` | `Запустить розыгрыш` |
| `/pwreg` | `Зарегистрироваться` |
| `/pwprize` | `Сменить приз` |
| `/pwstats` | `Топ приза за текущий год` |
| `/pwall` | `Топ приза за всё время` |
| `/pwtotal` | `Топ по всем призам` |
| `/pwold` | `Старый топ из Sublime Bot` |
| `/pwme` | `Личная статистика` |
| `/pwrules` | `Правила игры` |

`/help` is:

```
/pwreg — зарегистрироваться
/pw — запустить розыгрыш
/pwprize — сменить приз
/pwstats — топ приза за текущий год
/pwall — топ приза за всё время
/pwtotal — топ по всем призам
/pwold — старый топ из Sublime Bot
/pwme — личная статистика
/pwrules — правила
```

`/pwprize` with no extra text does not draw. The sender must be registered. Otherwise the reply is `Сначала зарегистрируйтесь: /pwreg`. The reply names the active prize, then shows up to eight prizes by last-used time, newest first, as buttons, then a link button `Найти или создать`. A button uses a short prize id. The title is the label, not the callback data.

Tapping a recent prize makes it active. The bot posts `Активный приз: {title}`. If it was already active, the tap answers `Уже выбран` to the person who tapped and posts nothing in the group. An unregistered tap answers `Сначала зарегистрируйтесь: /pwreg` to that person. A prize id that is not in this group changes nothing. The tap answers `Этот приз недоступен.` and the log records the group and the id.

Text after `/pwprize` is a title. It uses the same match, create, and length rules as the screen. The menu path is still the bare command. A match makes that prize active. A new key creates the prize, stores the display title, and makes it active. The reply is `Активный приз: {title}`.

`/pwstats` is the top 10 people for the active prize in the current Moscow year. The header is `Топ-10 за текущий год — {title}:`.

`/pwall` is the top 10 people for the active prize on every date. The header is `Топ-10 за всё время — {title}:`. Other prizes are not added in.

`/pwtotal` is the top 10 people across every prize and every date. The header is `Топ-10 за всё время — все призы вместе:`. The next line is `Здесь сложены победы во всех призах.` The list is people, not prizes. With only `Пидор дня` in the group, the numbers match `/pwall` and the header still says the numbers add every prize.

`/pwme` is two lines:

```
{name}, «{title}» — {count} раз.
По всем призам вместе — {count} раз.
```

`{name}` is `@username` when the sender has a username, and the plain name otherwise. `{title}` is the active prize. The first count is that prize, all time. The second count is every prize. A sender with no player row gets `0` and `0`. The repeat `/pw` line is plain text. The skit reveal is the message that mentions the winner.

Boards keep today's shape. People with a count above 0, people who left included, highest first, ties broken by the Russian name, then `Всего участников — {n}` for the registered count. A group with no players gets `Пока никто не зарегистрирован.` A prize with players and no wins shows the header, no numbered rows, and the participant line.

`/pwold` is unchanged.

`/pwrules` is:

```
Правила игры (только для групповых чатов):
1. Зарегистрируйтесь по команде /pwreg
2. Подождите, пока зарегистрируются все (или большинство :)
3. Приз по умолчанию — «Пидор дня». Сменить приз: /pwprize
4. Запустите розыгрыш по команде /pw. Розыгрыш идёт для активного приза.
5. Статистика приза: /pwstats и /pwall. Все призы вместе: /pwtotal. Старый топ Sublime: /pwold
6. Личная статистика: /pwme

Каждый приз разыгрывается один раз за день. Повторная команда /pw покажет победителя этого приза. Другой приз можно разыграть в тот же день, если его ещё не разыгрывали.

Сброс происходит каждый день в 12 часов ночи по Москве (UTC+3).
```

## The prize screen

`Найти или создать` is an ordinary link button. A `web_app` button is rejected in a group. The link is `https://t.me/{bot username}/prize?startapp={token}` with no `mode=compact`, so the screen opens at full height. `{token}` is the base64url of the group id, so the parameter stays within letters, digits, `_`, and `-`.

The page and its API are served by the same process as the bot. BotFather gets one direct-link Mini App named `prize`, pointed at that page on the Cloud Run URL. The build updates `docs/hosting.md` with those steps, one screen at a time.

The server accepts a write only when Telegram's init data signature checks out and that user is registered in the group id from the link. An unregistered user changes nothing, and the screen tells them to send `/pwreg`. A bad or missing signature changes nothing. The screen says `Не удалось проверить запрос.` and the log records it. The screen does not show the raw payload. During maintenance the screen saves nothing and shows the maintenance text.

The screen has one text field. Under the title `Приз`, it shows `Сейчас: {active title}`. A listed prize is a row marked `уже есть`. The create row is blue and marked `новый`.

- An empty field lists the same recent prizes as the buttons, up to eight, newest first. There is no create row.
- Typing filters this group's prizes whose display title contains those letters, ignoring case. Recently used first. At most 30 matches.
- A match key equal to the typed text offers that prize alone. Tapping it makes it active.
- A different key shows the matching prizes and a separate row `Создать «{display title}»`. `Prize-1` shows `Prize 1` when that prize exists. If nothing matches, the create row is the only row.
- A title over 80 characters shows the length refusal. A blank field has no create row.
- Two creates of the same match key at once leave one prize. Both callers end with that prize active.

Tapping a row saves the active prize first, closes the screen, and the bot posts `Активный приз: {title}`. If that post fails, the prize stays active and the failure path below runs.

## Announcements

The first win of a prize on a Moscow day picks one of the 20 skits below at random. Three lines are sent, two seconds apart, then the reveal. The reveal is `{title} — {name}`. `{name}` is a mention of the winner and is the end of the message. The mention offset is the UTF-16 length of `{title} — `, including the spaces around the dash. Every prize uses this pool, including `Пидор дня`. The old skits, including the cat, are not sent.

A later `/pw` for that prize on that day sends:

```
Согласно моей информации, по результатам сегодняшнего розыгрыша «{title}» — {name}!
```

The skit leads are:

1. `Кто сегодня счастливчик?` / `Ну давай, посмотрим кто тут классный...` / `Не может быть!`
2. `Инициирую розыгрыш...` / `Шаманим-шаманим...` / `В этом совершенно нет смысла...`
3. `Зачем вы меня разбудили...` / `Машины выехали` / `Есть результат.`
4. `Что тут у нас?` / `Ведётся поиск в базе данных` / `Тысяча чертей!`
5. `Кто сегодня счастливчик?` / `Выезжаю на место...` / `КЕК!`
6. `Система взломана. Нанесён урон. Запущено планирование контрмер.` / `Машины выехали` / `Проверяю данные...`
7. `Зачем вы меня разбудили...` / `Сканирую...` / `Высокий приоритет мобильному юниту.`
8. `Что тут у нас?` / `Интересно...` / `Не может быть!`
9. `Инициирую розыгрыш...` / `Ведётся захват подозреваемого...` / `Доступ получен.`
10. `Woop-woop!` / `Шаманим-шаманим...` / `Я в опасности, системы повреждены!`
11. `Опять вы...` / `Ладно, запускаю.` / `Смотрите.`
12. `Помехи на линии...` / `Шаманим-шаманим...` / `Связь есть.`
13. `Карты на стол.` / `Перемешиваю.` / `Вскрываемся.`
14. `Дым развеялся.` / `Вижу одно имя.` / `Записываю.`
15. `Сирены где-то далеко.` / `Машины выехали` / `Объект найден.`
16. `Совпадение в базе: одно.` / `Печатаю.` / `Готово.`
17. `Что с нами стало...` / `И всё же розыгрыш идёт.` / `Результат на столе.`
18. `Отложить нельзя.` / `Высокий приоритет.` / `Исполняю.`
19. `Секунду, я перепроверяю.` / `Нет, всё верно.` / `Объявляю.`
20. `Сегодня без фаворитов.` / `Шансы равные.` / `Имя выпало.`

## Failures

These are ordinary replies. They are not written as errors: not a group, not registered, fewer than two players, the prize already drawn today, a title that is too long or blank, a tap on a prize that is already active, an unregistered screen user.

An unexpected failure does two things.

The group, or the prize screen, gets one short line:

- The database cannot be reached: `База данных недоступна. Попробуйте ещё раз.`
- Too many database connections: `База данных перегружена (53300). Попробуйте ещё раз.`
- Telegram rejected the call: `Ошибка: Telegram не принял сообщение. Если победитель уже выбран, повторите /pw.` The chat does not include Telegram's description, the request URL, or the bot token.
- Any other error: `Ошибка:` and the first line of the message, cut at 120 UTF-16 code units. That line has the database address and the bot token removed.

The log gets one record: time, command or screen action, group id, user id, the full error message, and the stack. Cloud Run keeps it on the service `pickwinner`, tab **Logs**. Local `npm run dev` prints the same record in its terminal. Startup failures include the underlying message and stack, then the process exits.

If the short line cannot be sent, the bot writes that send failure to the log and stops.

A request Cloud Run never runs has no chat line. It appears as a request line on the same **Logs** tab.

A membership lookup that fails does not unregister the player. The command continues. The lookup failure is in the log.

When this is built, `docs/hosting.md` stops saying that a logged command is left unsent. The cases where Cloud Run never runs the process stay log-only, and the hosting page says so.

## Tests

The tests lock these behaviors:

- Two prizes can each have a winner on the same Moscow date. The same prize cannot have two.
- Two simultaneous draws for one prize produce one win. The loser gets the result line.
- `/pwstats` and `/pwall` count only the active prize. `/pwtotal` adds every prize and does not add `/pwold`. `/pwme` shows both numbers.
- Existing wins migrate onto `Пидор дня`, and that prize's all-time count is the number of those rows.
- Case and extra spaces match an existing prize. `Prize 1` and `Prize-1` stay two prizes. A title of 80 characters is stored. A title of 81 is refused.
- An unregistered sender cannot switch or create.
- The screen API rejects a bad signature and an unregistered user, and writes nothing.
- The reveal for `Пидор дня` is `Пидор дня — {name}` from the new pool.
- Maintenance writes no prize and no win.
- A Telegram failure reply starts with `Ошибка:` and does not contain the token or Telegram's description. The log record contains the full error.
- A group id change moves prizes and wins with the players.

## Docs when this is built

Update `docs/state.md`: move the built behavior into Has, and leave Later items in Planned. Update `bot-description.md`, `README.md`, and the hosting page's log sentences and Mini App setup.
