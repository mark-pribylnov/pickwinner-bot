import type { Pool } from "pg";
import { activePrizeLine, noPrizeMenuText, prizeMenuText, resultLine, ru } from "./copy.js";
import { gameDate, gameYear } from "./dates.js";
import {
  activatePrize,
  activateTitle,
  countWins,
  ensureNewGroupPrize,
  getActivePrize,
  getPick,
  hasPrizeRow,
  listPlayers,
  listPrizes,
  type PlayerRow,
  registerPlayer,
  reviveDefaultPrize,
  setRegistered,
  tryRecordWin,
  updateProfile,
} from "./db.js";
import { logFailure } from "./failure.js";
import { reconcileRegistered, type MemberView } from "./members.js";
import { plainName } from "./names.js";
import { decidePlay } from "./play.js";
import { buttonLabel, prizeLink, prizeListLink, titleIssue } from "./prize.js";
import { keyboardReply, textReply, type Reply } from "./reply.js";
import { buildSkit, scripts } from "./scripts.js";
import { allTimeHeader, emptyBoard, formatBoard, meLine, sublimeHeader, sublimeNote, totalHeader, yearHeader } from "./stats.js";

export type Actor = {
  chatId: string;
  userId: string;
  username: string;
  firstName: string;
};

export async function botEntered(pool: Pool, chatId: string): Promise<Reply | null> {
  if (await hasPrizeRow(pool, chatId)) return null;
  return textReply(ru.defaultPrizeWelcome);
}

export async function register(pool: Pool, actor: Actor): Promise<Reply> {
  const result = await registerPlayer(pool, actor);
  await ensureNewGroupPrize(pool, actor.chatId);
  return textReply(result === "already" ? ru.alreadyRegistered : ru.registered);
}

export async function play(
  pool: Pool,
  actor: Actor,
  opts: {
    now: Date;
    randomIndex: (length: number) => number;
    scriptIndex: (length: number) => number;
    lookup: (userId: string) => Promise<MemberView>;
  },
): Promise<Reply> {
  await updateProfile(pool, actor);
  await reconcileRegistered(pool, actor.chatId, opts.lookup);
  await preparePrizes(pool, actor.chatId);
  const players = await listPlayers(pool, actor.chatId);
  const sender = players.find((player) => player.userId === actor.userId);
  if (sender?.registered !== true) return textReply(ru.registerBeforePlay);
  const prize = await getActivePrize(pool, actor.chatId);
  if (!prize) return textReply(ru.choosePrize);
  const registered = players
    .filter((player) => player.registered)
    .sort((left, right) => left.userId.localeCompare(right.userId));
  const date = gameDate(opts.now);
  const existing = await getPick(pool, actor.chatId, prize.id, date);
  const decision = decidePlay({
    senderRegistered: sender?.registered === true,
    registeredUserIds: registered.map((player) => player.userId),
    alreadyPicked: existing !== null,
    randomIndex: opts.randomIndex,
  });
  if (!decision.ok) {
    if (decision.reason === "not_registered") return textReply(ru.registerBeforePlay);
    if (decision.reason === "need_another_player") return textReply(ru.needAnotherPlayer);
    return textReply(resultLine(prize.title, winnerName(players, existing?.userId ?? "")));
  }
  const chosen = registered.find((player) => player.userId === decision.userId);
  if (!chosen) throw new Error("draw selected a player who is not registered");
  const recorded = await tryRecordWin(pool, actor.chatId, prize.id, date, chosen.userId);
  if (recorded === "conflict") {
    const winner = await getPick(pool, actor.chatId, prize.id, date);
    return textReply(resultLine(prize.title, winnerName(players, winner?.userId ?? chosen.userId)));
  }
  return buildSkit(opts.scriptIndex(scripts.length), chosen, prize.title);
}

function winnerName(players: readonly PlayerRow[], userId: string): string {
  const player = players.find((row) => row.userId === userId);
  return player ? plainName(player) : userId;
}

export async function yearStats(pool: Pool, actor: Actor, now: Date): Promise<Reply> {
  const board = await openBoard(pool, actor);
  if (!board.ok) return textReply(board.text);
  const counts = await countWins(pool, actor.chatId, { prizeId: board.prize.id, year: gameYear(now) });
  return textReply(renderBoard(yearHeader(board.prize.title), board, counts));
}

export async function allTimeStats(pool: Pool, actor: Actor): Promise<Reply> {
  const board = await openBoard(pool, actor);
  if (!board.ok) return textReply(board.text);
  const counts = await countWins(pool, actor.chatId, { prizeId: board.prize.id });
  return textReply(renderBoard(allTimeHeader(board.prize.title), board, counts));
}

export async function totalStats(pool: Pool, actor: Actor): Promise<Reply> {
  await updateProfile(pool, actor);
  await preparePrizes(pool, actor.chatId);
  const players = await listPlayers(pool, actor.chatId);
  const empty = emptyBoard(players);
  if (empty) return textReply(empty);
  const counts = await countWins(pool, actor.chatId);
  const participants = players.filter((player) => player.registered).length;
  return textReply(renderBoard(totalHeader, { players, participants }, counts));
}

export async function meStats(pool: Pool, actor: Actor): Promise<Reply> {
  await updateProfile(pool, actor);
  await preparePrizes(pool, actor.chatId);
  const players = await listPlayers(pool, actor.chatId);
  const prize = await getActivePrize(pool, actor.chatId);
  if (!prize) return textReply(players.some((player) => player.registered) ? ru.choosePrize : ru.noOneRegistered);
  const self = players.find((player) => player.userId === actor.userId);
  const prizeCounts = await countWins(pool, actor.chatId, { prizeId: prize.id });
  const totalCounts = await countWins(pool, actor.chatId);
  return textReply(
    meLine(self ?? actor, prize.title, prizeCounts.get(actor.userId) ?? 0, totalCounts.get(actor.userId) ?? 0),
  );
}

export async function sublimeStats(pool: Pool, actor: Actor): Promise<Reply> {
  await updateProfile(pool, actor);
  const players = await listPlayers(pool, actor.chatId);
  const empty = emptyBoard(players);
  if (empty) return textReply(empty);
  const rows = players.map((player) => ({
    name: plainName(player),
    count: player.importedAllTime,
  }));
  const participants = players.filter((player) => player.registered).length;
  return textReply(`${formatBoard(sublimeHeader, rows, participants)}\n\n${sublimeNote}`);
}

function renderBoard(
  header: string,
  board: { players: PlayerRow[]; participants: number },
  counts: Map<string, number>,
): string {
  const rows = board.players.map((player) => ({
    name: plainName(player),
    count: counts.get(player.userId) ?? 0,
  }));
  return formatBoard(header, rows, board.participants);
}

async function openBoard(
  pool: Pool,
  actor: Actor,
): Promise<
  | { ok: false; text: string }
  | { ok: true; prize: { id: string; title: string }; players: PlayerRow[]; participants: number }
> {
  await updateProfile(pool, actor);
  await preparePrizes(pool, actor.chatId);
  const players = await listPlayers(pool, actor.chatId);
  const empty = emptyBoard(players);
  if (empty) return { ok: false, text: empty };
  const prize = await getActivePrize(pool, actor.chatId);
  if (!prize) return { ok: false, text: players.some((player) => player.registered) ? ru.choosePrize : ru.noOneRegistered };
  const participants = players.filter((player) => player.registered).length;
  return { ok: true, prize, players, participants };
}

export async function prizeCommand(pool: Pool, actor: Actor, raw: string, botUsername: string): Promise<Reply> {
  await updateProfile(pool, actor);
  await reviveDefaultPrize(pool, actor.chatId);
  if (!(await isRegistered(pool, actor))) return textReply(ru.registerBeforePlay);
  if (titleIssue(raw) === "empty") {
    await ensureNewGroupPrize(pool, actor.chatId);
    return showPrizes(pool, actor, botUsername);
  }
  if (titleIssue(raw) === "too_long") return textReply(ru.prizeTooLong);
  const saved = await activateTitle(pool, actor.chatId, raw);
  if (!saved.ok) return textReply(ru.prizeTooLong);
  return textReply(activePrizeLine(saved.title));
}

export async function choosePrize(
  pool: Pool,
  actor: Actor,
  prizeId: string,
): Promise<{ toast: string | null; post: Reply | null }> {
  if (!(await isRegistered(pool, actor))) return { toast: ru.registerBeforePlay, post: null };
  const result = await activatePrize(pool, actor.chatId, prizeId);
  if (result.status === "missing") {
    logFailure({
      action: "prize-callback",
      chatId: actor.chatId,
      userId: actor.userId,
      error: new Error(`prize unavailable ${prizeId}`),
    });
    return { toast: ru.prizeUnavailable, post: null };
  }
  if (result.status === "same") return { toast: ru.alreadySelected, post: null };
  return { toast: null, post: textReply(activePrizeLine(result.title)) };
}

async function showPrizes(pool: Pool, actor: Actor, botUsername: string): Promise<Reply> {
  const prize = await getActivePrize(pool, actor.chatId);
  const recent = (await listPrizes(pool, actor.chatId)).slice(0, 8);
  return keyboardReply(prize ? prizeMenuText(prize.title) : noPrizeMenuText(), [
    ...recent.map((item, index) => [
      { text: buttonLabel(item.title, index + 1), callbackData: `prize:${item.id}` },
    ]),
    [{ text: ru.findOrCreate, url: prizeLink(botUsername, actor.chatId) }],
    [{ text: ru.allPrizes, url: prizeListLink(botUsername, actor.chatId) }],
  ]);
}

async function preparePrizes(pool: Pool, chatId: string): Promise<void> {
  await reviveDefaultPrize(pool, chatId);
  await ensureNewGroupPrize(pool, chatId);
}

async function isRegistered(pool: Pool, actor: Actor): Promise<boolean> {
  const players = await listPlayers(pool, actor.chatId);
  return players.some((player) => player.userId === actor.userId && player.registered);
}

export async function memberLeft(pool: Pool, chatId: string, userId: string): Promise<void> {
  await setRegistered(pool, chatId, userId, false);
}

export async function memberJoined(pool: Pool, actor: Actor): Promise<void> {
  await updateProfile(pool, actor);
}
