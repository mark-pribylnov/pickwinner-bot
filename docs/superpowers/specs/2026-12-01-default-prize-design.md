# Default prize «Человек дня 🌟»

Approved. Not built. `docs/state.md` says what is live. This spec changes the prize a new chat starts with, and tells that chat how to name another one.

## Intent

A new chat starts with «Человек дня 🌟». The title is one a child can hear and an adult still wants on the board. A chat that already has prizes keeps them, including «Пидор дня» and the wins on that row.

The group learns at the start that this prize is the default and that `/prize` creates another one. `/rules` says the same thing for every chat.

## The default title

The default title is `Человек дня 🌟`. One space sits before the star. The star is part of the stored title. Its match key is `человек дня 🌟`. Typing `Человек дня` without the star is a different prize.

A group with no prize rows gets that prize, set active, at the same moments that create the prize today: the first `/reg`, and `/play`, `/prize`, `/stats`, `/all`, `/total`, and `/me`.

A group that already has any prize row keeps those rows. Startup leaves that group unchanged. The startup backfill that attaches a pick with no prize stays on the title «Пидор дня» and the match key `пидор дня`. Deploying this change adds no prize, switches no active prize, and renames no row.

When every prize in a group is deleted, the next `/play`, `/prize`, `/stats`, `/all`, `/total`, or `/me` brings «Человек дня 🌟» back, active, the way those commands bring the default back today. If that group already has a row whose match key is `человек дня 🌟`, that same row is cleared of its deletion and made active, and its wins count. A deleted «Пидор дня» stays deleted. `/reg` still does not bring a deleted prize back.

## What the player sees

`/rules` line 3 is:

```
3. Приз по умолчанию — «Человек дня 🌟». Создать другой приз: /prize
```

The rest of `/rules` stays. `/rules` is the same text in every chat. A chat whose active prize is «Пидор дня» still reads «Человек дня 🌟» as the default, and still reads how to create another prize.

When the bot enters a group or a supergroup from outside, including when it enters already as an admin, and that group has no prize rows, it sends:

```
Приз по умолчанию — «Человек дня 🌟».
Создать другой приз: /prize
Дальше: /reg, затем /play. Правила: /rules
```

That message creates no prize. The first `/reg` still answers `Вы в игре.`, and that command is what creates the prize row. A second `/reg` still answers `Эй, ты уже в игре!`

A group that already has a prize row, including a deleted one, gets no tutorial when the bot enters again. If the bot is removed and enters again while the group still has no prize rows, it sends the tutorial again. A private chat and a channel get no tutorial. A later promotion, while the bot is already in the group, sends nothing. Maintenance sends nothing and saves nothing.

## What leaves the plan

The planned picture for the first win of «Пидор дня», the one that ends `ВЖУХ И ТЫ ПИДОР,`, leaves `docs/state.md`. This change adds no picture. Every prize, including «Человек дня 🌟», keeps today's skit and the reveal `{title} — {name}`.

## Out of scope

- Renaming a stored «Пидор дня».
- Refusing a title a group types, including the old default.
- A separate tutorial for each person who joins later.
- A change to `/help` or `/start`.
- A new picture or a new skit.

## Tests

- A new group's first prize is «Человек дня 🌟», and it is active.
- Typing `Человек дня` without the star creates a second prize. «Человек дня 🌟» stays as it was.
- A group that already has «Пидор дня» still has that title after startup. Startup does not insert «Человек дня 🌟» there.
- Deleting the last live prize and running `/play` brings «Человек дня 🌟». A deleted «Пидор дня» in that group stays deleted. If the deleted row is already «Человек дня 🌟», that row comes back and its wins count.
- `/reg` on a group whose prizes are all deleted does not bring one back.
- `/rules` contains the new line 3.
- The bot entering a group with no prize rows, including entering already as an admin, sends the three tutorial lines and inserts no prize. Entering again after removal, while the group still has no prize rows, sends them again.
- The bot entering a group that has a prize row sends nothing.
- A private chat, a channel, and maintenance send nothing.
- A promotion while the bot is already in the group sends nothing.

## Docs when this is built

Update `docs/state.md`: the default prize and the tutorial go under Has, and this spec leaves Planned. The picture for «Пидор дня» stays gone. Update `README.md` and `bot-description.md` so the default they name is «Человек дня 🌟».
