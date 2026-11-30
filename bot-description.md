# Pickwinner

A Telegram bot for a group. The game and every reply are in Russian.

## Commands

- `/pwreg` — register.
- `/pw` — draw the active prize.
- `/pwprize` — switch the active prize, or add one.
- `/pwstats` — the active prize's top 10 for the current year.
- `/pwall` — that prize's top 10 of all time.
- `/pwtotal` — top 10 across every prize. The message says the numbers are added together.
- `/pwold` — imported Sublime all-time top 10. The menu label is `Старый топ из Sublime Bot`. The message says those numbers stay out of the Pickwinner stats.
- `/pwme` — your count for the active prize, and your combined total.
- `/pwrules` — the rules.

`/start` and `/help` list the commands. The game commands work in group chats. In a private chat or a channel the bot says the game is for groups only.

## The game

Each group has its own registered list, its own winners, and its own stats.

You register with `/pwreg`. You stay registered until you leave the group. You do not register again the next day. If you leave, you drop out of the draw and keep your wins. If you join again, register again. Every prize uses that same list.

Only a registered player may run `/pw`. With one registered player the bot asks for another player, and that reply does not use up the day's draw.

The default prize is «Пидор дня». `/pwprize` makes another prize active, or adds one the group names. Recent prizes are buttons. `Найти или создать` opens a screen that shows the active prize, marks saved prizes `уже есть`, and offers a blue create row.

Each prize is drawn once per Moscow day. The day resets at midnight Moscow (UTC+3). `/pwrules` says so. Another prize can still be drawn the same day. `/pw` picks one registered person at random, once two or more are registered. The draw is even, yesterday's winner can be picked again, and the person who ran `/pw` can win.

The first win of a prize on a day sends a short skit and a mention of the winner. A later `/pw` for that prize sends one line with the winner's name. It does not repeat the skit. Every prize uses the same skits.

## Scores and stats

Every win is saved on the person's Telegram user id. The wins stay with that id, so a changed username does not reset them.

Old Sublime totals can be loaded from a file as plain numbers. `/pwold` shows the all-time numbers and says they stay out of the Pickwinner stats. `/pwstats`, `/pwall`, `/pwtotal`, and `/pwme` count only this bot's wins.

The stats list people with a count above 0, and that includes people who left. They show the top 10, highest first, and end with the number of registered players. `/pwstats` counts the active prize for the current year. `/pwall` counts that prize for all time. `/pwtotal` adds every prize. A person with no username is shown by first name.

## Maintenance

`npm run dev` does not play. It answers every command with a maintenance line. The part after `Попробуйте позже` is a spoiler. The prize screen saves nothing and shows that same text. While it runs, the hosted bot does not receive commands.

## Stack

- TypeScript
- Node.js
- grammY
- Long polling on a developer machine, a webhook on Cloud Run
- Postgres (`DATABASE_URL`)
