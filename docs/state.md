# Development state

This file is the current picture of the app. Update it in the same change as any behavior change. The rule is in `AGENTS.md`.

A spec in `docs/superpowers/specs/` is a plan. `2026-11-24-pickwinner-design.md` is what the first bot was built from. `2026-11-27-replace-sublime-design.md` is built. It replaced the English commands with the Russian draw. `docs/superpowers/plans/2026-11-27-replace-sublime.md` is the build log for that work. It still shows the old `/pidor` command names. Do not copy commands from it. The names in this file are the ones the bot uses. `2026-11-30-prizes-design.md` is built. `2026-11-30-prize-screen-theme-design.md` is built. `2026-12-01-delete-prize-design.md` is built.

## Has

- A Telegram group game on grammY and Postgres. Local `npm run dev` long-polls. Cloud Run receives commands at `/telegram`.
- Russian commands `/pwreg`, `/pw`, `/pwprize`, `/pwstats`, `/pwall`, `/pwtotal`, `/pwold`, `/pwme`, and `/pwrules`, plus `/start` and `/help`. The menu shows those nine game commands, in Russian. The `/pwold` menu line is `Старый топ из Sublime Bot`. All player-facing text is Russian.
- The game day is a Moscow date (UTC+3). It rolls at midnight Moscow. `/pwrules` says so. A year is the Moscow year.
- Each group has its own prizes. One is active. The default is «Пидор дня». `/pw` draws the active prize. `/pwprize` switches it or adds one the group names. The reply names the active prize, then `Последние призы:`. Recent prizes are numbered buttons under that line. `Найти или создать` opens a full-height screen. It shows `Сейчас:` and the active prize, marks each saved prize `уже есть`, and offers a blue `Создать «…»` row marked `новый`. `Все призы` is the link under it and opens the list in the same screen. Any registered player can switch, add, or delete. The chat does not list every prize.
- `Все призы` lists every live prize, with a trash icon on each row. `Удалить` hides that prize from the list, the recent buttons, search, and the stats, and the group sees `Приз удалён: {title}`. The prize and its wins stay stored. The same title brings that prize back, and the wins count again. Deleting the active prize leaves none chosen while other prizes remain: `/pwprize` says `Приз не выбран.`, and `/pw`, `/pwstats`, `/pwall`, and `/pwme` say `Сначала выберите приз: /pwprize`. `/pwtotal` still answers and skips deleted prizes. Deleting the last live prize stays deleted until the next `/pw`, `/pwprize`, `/pwstats`, `/pwall`, `/pwtotal`, or `/pwme`, which brings the same «Пидор дня» back. `/pwreg` does not bring a deleted prize back.
- The prize screen follows the Telegram app's light or dark theme. Light is the white screen. Dark is the same layout on a dark background. Changing the Telegram theme while the screen is open updates it.
- One winner per prize per Moscow day. Another prize can still be drawn the same day. The draw is even among the same registered players, at least two, and the sender can win. The winner is saved before the reply. Two `/pw` commands at the same moment for the same prize produce one winner.
- The first win of a prize on a day sends one of 20 skits, then `{title} — {name}` with a mention of the winner. A later `/pw` for that prize sends one result line and skips the skit. Every prize uses that same pool.
- A person registers once with `/pwreg` and stays registered until they leave. A second `/pwreg` while they are already registered answers `Эй, ты уже в игре!`. Leaving drops them from the draw and keeps their wins. Joining again requires `/pwreg`. The wins stay on the Telegram user id. The same list is used for every prize.
- `/pwstats` is the active prize's top 10 for the current year. `/pwall` is that prize's top 10 of all time. `/pwtotal` adds every live prize and says so. `/pwme` shows the active prize and the combined total. Those four count only wins this bot recorded. `/pwold` is the top 10 of the imported Sublime all-time totals, and the message says those numbers stay out of the Pickwinner stats. The top 10 lists people with a count above 0, leavers included, highest first, and ends with the number of registered players.
- Imported totals. `npm run import-history` reads `history.json` (see `history.example.json`) and stores each person's all-time and year count as numbers. `/pwold` shows the stored all-time number. A later import replaces those stored numbers. The stored year count stays unused.
- A private chat or a channel gets `Эта игра только для групповых чатов.` for the group commands. `/pwrules`, `/start`, and `/help` still answer.
- An unexpected failure sends one short cause to the chat, or to the prize screen. Telegram's own error text stays in the log, with the message and the stack. A request Cloud Run never runs has no chat line. It shows on the service `pickwinner`, tab **Logs**.
- `npm run dev` runs with `MAINTENANCE=1`. It long-polls with the token in `.env`, does not play, saves nothing, and answers every command with the maintenance line. The prize screen saves nothing and shows that same text. The part after `Попробуйте позже` is a spoiler in the chat. While it runs, Cloud Run does not receive commands. Stopping it does not register the webhook again.
- Group privacy stays enabled in BotFather (`/setprivacy` → **Enable**). The group member list shows **нет доступа к сообщениям**. The bot receives its own commands, replies to itself, mentions, and join/leave notices. It does not receive ordinary chat.

## Has not

- English commands `/register`, `/play`, and `/stats`.
- Admin removal of a player.
- Per-year commands for past years.
- Slap, me, shrug, or any other command beyond the list above.
- A key-value store, a notebook, or game releases.
- A second bot token.
- Access to every group message. BotFather privacy stays **Enable**. The member list must not say **имеет доступ к сообщениям**. The bot is not made a group admin to bypass that.
- An allowlist of groups. Every group that adds the bot plays, with its own roster and scores. What gets tight under a rush of groups is in `docs/hosting.md` under **Many groups**: one token, two Cloud Run instances, the skit holding the webhook request, and Neon's connection limit.

## Planned

- The first win of the default prize «Пидор дня» names the winner with the picture below, and the winner's name follows the comma. Other prizes still end with `{title} — {name}`. A later `/pw` the same day is unchanged. Not designed yet.

```
.∧＿∧ 
( ･ω･｡)つ━☆・*。 
⊂  ノ    ・゜+. 
しーＪ   °。+ *´¨) 
         .· ´¸.·*´¨) 
          (¸.·´ (¸.·'* ☆ ВЖУХ И ТЫ ПИДОР,
```

- Choosing a prize without Telegram's extra open step. The shorter screen that leaves the group visible is still the Mini App, and Telegram still asks before it opens. A picker in the message field, which is not a Mini App, is not designed yet.
- Stats for a chosen interval: a week, a month, a year, a chosen month or year, and any from–to range. The win events in `docs/superpowers/specs/2026-11-30-prizes-design.md` are the data. The commands are not designed yet.
- While a player types a prize name, deleted prizes are suggested, look different from live prizes, and have a restore control. Not designed yet.
- A prize records who deleted it, and players can see that. Not designed yet.
- A separate roster per prize. Named in `docs/superpowers/specs/2026-11-30-prizes-design.md`. Not designed yet.
