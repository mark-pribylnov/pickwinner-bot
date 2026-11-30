# Many groups at once

Backlog. This is a map of the limits that exist today.

The target size is open. Which of these limits a later session changes is open. The first change at each limit is chosen when that work is built. The choices on the table then are: a short line so the player can send the command again, finishing the draw after the bot has answered Telegram, or raising a limit (Cloud Run instances, the Neon plan, the pool size). The choice waits until that work is built.

The running setup stays as `docs/hosting.md` describes it, under **Many groups**.

Numbers below for Neon were taken from Neon’s free-plan page on 1 December 2026. Numbers for Cloud Run were taken from Google’s Cloud Run pricing page the same day. Recheck both pages when this work is built. Prices move.

## What the free plans hold

The free allowances cover the compute for a short rush of draws. A database that stays awake all month uses up Neon’s free compute and then stops until the next month. A rush can still fail inside those allowances. Dozens of groups starting `/play` in the same second run into Telegram’s send cap. About 160 requests at once fill the two Cloud Run instances. Both of those happen while the free Cloud Run allowance is still unused.

Neon’s free plan gives each project 100 CU-hours of compute a month. The smallest compute is 0.25 CU, which is about 400 hours awake. A month is about 730 hours. Compute on the free plan sleeps after 5 minutes of quiet, and that sleep cannot be turned off. While it sleeps it uses no CU-hours. A query more often than every 5 minutes keeps it awake. Awake all month at 0.25 CU is about 180 CU-hours, past the 100. Neon then suspends that compute until the next monthly window. The rows stay. New connections fail. The chat gets `База данных недоступна. Попробуйте ещё раз.`

The free plan can autoscale that compute up to 2 CU while it is busy. A larger compute spends the 100 CU-hours faster. Storage on the free plan is 1 GB for the project. This game’s rows are small next to that. Storage is a limit to recheck if a later import or a long history grows the database. It is not the limit a rush of `/play` hits first.

Cloud Run here is request-based, 1 vCPU, 512 MiB, minimum instances 0, maximum instances 2, region `europe-west1`. That region is on Google’s Tier 1 price list. The free tier for request-based billing is 180,000 vCPU-seconds, 360,000 GiB-seconds, and 2 million requests a month, per billing account, applied as a spending discount at Tier 1 prices. 180,000 vCPU-seconds is 50 hours of one vCPU busy. The instance is billed while it is handling a request, and concurrent requests on that instance share those seconds. Two instances busy for one hour are 2 vCPU-hours of the 50. Memory is the looser meter: 360,000 GiB-seconds covers about 200 hours of a 512 MiB instance. A few thousand groups, at a handful of commands a day, still fit under 2 million requests.

Idle at zero instances costs nothing. Minimum instances 1 keeps a container up overnight and starts a bill. That is already called out in `docs/hosting.md`.

## The limits

Each limit below is live. The player-visible line is the one the bot sends today. The first change is unset.

### Neon sleeps, then it can stop for the month

After 5 quiet minutes the compute sleeps. `docs/hosting.md` calls that same sleep a few quiet minutes. The next query wakes it in about half a second. A connection that stayed open across that sleep can fail once. The command after that works.

If the 100 CU-hours are used up, the compute stays suspended until the next monthly window or a move to a paid plan. The chat gets `База данных недоступна. Попробуйте ещё раз.`

### Neon refuses connections past its cap

Each Cloud Run instance opens one Postgres pool. The pool’s default maximum is 10. Two instances are about 20 connections. The Cloud Run string uses Neon’s pooler (the host contains `-pooler`). The pooler accepts up to 10,000 client connections. At 0.25 CU, Postgres allows 112 connections, about 105 of them for the app. The pooler’s active server connections, per user per database, are about 90% of 112, near 100. Twenty client connections from the two instances sit inside that.

The chat line `База данных перегружена (53300). Попробуйте ещё раз.` is what the player sees when the error is `53300` or “too many clients”. Raising the Cloud Run instance cap while each instance still opens 10 connections is what walks into that cap. The full error stays in the logs.

### Cloud Run stops at two instances

There is no queue in the bot. Concurrency is Cloud Run’s default, 80 requests on an instance. Two instances can hold about 160 requests at once. A first `/play` of the day holds its request for the whole skit: three pauses of 2 seconds, then the reveal, after one membership check per registered player. Those requests are mostly waiting, and they still occupy a slot.

When both instances are full, further commands wait or Cloud Run rejects them before the process runs. Those chats get no line from the bot. The request shows on the service `pickwinner`, tab **Logs**. The running service caps instances at 2. That cap refuses commands while the free vCPU allowance is still unused.

The first command after a quiet stretch also waits for a cold start. Neon may be waking in the same moment.

### Telegram’s send cap, one token

One bot token serves every group. Telegram allows about one message per second in a single chat, and about 30 messages per second across all chats. One draw sends four messages, two seconds apart, so one group is inside that limit. Many groups whose first line goes out in the same second can receive HTTP 429.

The chat gets `Ошибка: Telegram не принял сообщение. Если победитель уже выбран, повторите /play.` The bot does not retry. Telegram’s own description stays in the log. The winner is already saved, so the skit can stop after the first lines. The next `/play` for that prize sends the one-line result.

### `/play` holds the request

The pauses happen inside the webhook request. The handler waits up to 50 seconds. The Cloud Run request timeout in this setup is 60 seconds. Before the draw, `/play` asks Telegram about each registered person, one at a time. A group with a very large roster can spend that whole window on those checks. The chat can get only part of the skit. If the process is still running when something fails, it sends one short line. If the winner was saved, the next `/play` for that prize sends the result line.

`/stats` and `/all` are a top 10, so a huge roster does not make those messages too long. The slow command is `/play`.

### Any group can add the bot

There is no allowlist. Players, prizes, and wins are stored under that group’s chat id. Two groups do not share them. Every group uses the same token, the same two instances, and the same Neon project. A rush of new groups spends the same allowances as the groups that already play.

### One process is the whole bot

`npm run dev` runs with `MAINTENANCE=1`. Every group gets the maintenance line, and Cloud Run receives nothing, because starting the local process deletes the webhook. Stopping it does not register the webhook again. The hosted bot receives commands again only when a Cloud Run revision with `WEBHOOK_URL` set calls `setWebhook`.

## When this is built

A later session, before any code:

1. Recheck the Neon and Cloud Run pages and replace any number here that has moved.
2. Choose which limits in this file that session will change.
3. Choose a target size, or keep working one limit at a time.
4. For each limit it changes, choose the first change: a short line and the player sends the command again, the draw finishes after Telegram has been answered, or a higher limit.
5. Write those choices into a build spec. This file stays the map of the limits. A build spec is a separate file.

Leave an implementation plan unwritten until those choices exist.
