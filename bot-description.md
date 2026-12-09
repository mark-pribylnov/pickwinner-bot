# Pickwinner

A Telegram bot for a group. The game and every reply are in Russian.

## Commands

- `/reg` — register.
- `/play` — draw the active prize.
- `/prize` — switch the active prize, or add one.
- `/stats` — the active prize's top 10 for the current year.
- `/all` — that prize's top 10 of all time.
- `/total` — top 10 across every prize. The message says the numbers are added together.
- `/old` — imported Sublime all-time top 10. The menu label is `Старый топ из Sublime Bot`. The message says those numbers stay out of the Pickwinner stats.
- `/me` — your count for the active prize, and your combined total.
- `/rules` — the rules.

`/start` and `/help` list the commands. The game commands work in group chats. In a private chat or a channel the bot says the game is for groups only.

## Talking to the bot

A group message that mentions the bot and is not a command gets one short answer from the free-tier `qwen/qwen3.8-27b` model on Groq, in Russian. The answer uses the group's active prize, stats, today's winners, and prize list. It cannot register, draw, change or delete a prize, or run a command. It needs `AI_API_KEY`; without it the bot says `ИИ пока не подключён.`. Private chats, captions, edited messages, and replies without a mention get no answer. There is no memory between mentions. The feature is built but currently broken in the hosted service: every mention answers `ИИ не ответил. Попробуйте ещё раз.` See `docs/state.md` under **Needs a fix**.

## The game

Each group has its own registered list, its own winners, and its own stats.

You register with `/reg`. You stay registered until you leave the group. You do not register again the next day. If you leave, you drop out of the draw and keep your wins. If you join again, register again. Every prize uses that same list.

Only a registered player may run `/play`. With one registered player the bot asks for another player, and that reply does not use up the day's draw.

The default prize is «Человек дня 🌟». `/prize` makes another prize active, or adds one the group names. Recent prizes are buttons. `Найти или создать` opens a screen that shows the active prize, marks saved prizes `уже есть`, and offers a blue create row.

Each prize is drawn once per Moscow day. The day resets at midnight Moscow (UTC+3). `/rules` says so. Another prize can still be drawn the same day. `/play` picks one registered person at random, once two or more are registered. The draw is even, yesterday's winner can be picked again, and the person who ran `/play` can win.

The first win of a prize on a day sends a short skit and a mention of the winner. A later `/play` for that prize sends one line with the winner's name. It does not repeat the skit. Every prize uses the same skits.

## Scores and stats

Every win is saved on the person's Telegram user id. The wins stay with that id, so a changed username does not reset them.

Old Sublime totals can be loaded from a file as plain numbers. `/old` shows the all-time numbers and says they stay out of the Pickwinner stats. `/stats`, `/all`, `/total`, and `/me` count only this bot's wins.

The stats list people with a count above 0, and that includes people who left. They show the top 10, highest first, and end with the number of registered players. `/stats` counts the active prize for the current year. `/all` counts that prize for all time. `/total` adds every prize. A person with no username is shown by first name.

## Maintenance

`npm run dev` does not play. It answers every command with a maintenance line. The part after `Попробуйте позже` is a spoiler. The prize screen saves nothing and shows that same text. While it runs, the hosted bot does not receive commands.

## Stack

- TypeScript
- Node.js
- grammY
- Long polling on a developer machine, a webhook on Cloud Run
- Postgres (`DATABASE_URL`)
