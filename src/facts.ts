import type { Pool } from "pg";
import { countWins, getActivePrize, listPicksOnDate, listPlayers, listPrizes } from "./db.js";
import { gameDate, gameYear } from "./dates.js";
import type { Actor } from "./game.js";
import { plainName } from "./names.js";
import { topTen, type CountRow } from "./stats.js";

export type GameFacts = {
  date: string;
  year: number;
  activePrize: string | null;
  prizes: string[];
  registeredPlayers: number;
  sender: { name: string; username: string; registered: boolean; winsForActivePrize: number; winsTotal: number };
  yearTop: CountRow[];
  activePrizeAllTimeTop: CountRow[];
  allPrizesTop: CountRow[];
  sublimeTop: CountRow[];
  todayWinners: Array<{ prize: string; name: string }>;
};

export async function gameFacts(pool: Pool, sender: Actor, now: Date): Promise<GameFacts> {
  const date = gameDate(now);
  const year = gameYear(now);
  const players = await listPlayers(pool, sender.chatId);
  const active = await getActivePrize(pool, sender.chatId);
  const prizes = await listPrizes(pool, sender.chatId);
  const noCounts = new Map<string, number>();
  const [yearCounts, activeCounts, totalCounts, picks] = await Promise.all([
    active ? countWins(pool, sender.chatId, { prizeId: active.id, year }) : Promise.resolve(noCounts),
    active ? countWins(pool, sender.chatId, { prizeId: active.id }) : Promise.resolve(noCounts),
    countWins(pool, sender.chatId),
    listPicksOnDate(pool, sender.chatId, date),
  ]);

  const byId = new Map(players.map((player) => [player.userId, player]));
  const self = byId.get(sender.userId);
  const nameOf = (userId: string): string => {
    const player = byId.get(userId);
    return player ? plainName(player) : userId;
  };
  const rowsFor = (counts: Map<string, number>): CountRow[] =>
    players.map((player) => ({ name: plainName(player), count: counts.get(player.userId) ?? 0 }));

  return {
    date,
    year,
    activePrize: active?.title ?? null,
    prizes: prizes.slice(0, 30).map((prize) => prize.title),
    registeredPlayers: players.filter((player) => player.registered).length,
    sender: {
      name: sender.firstName,
      username: sender.username,
      registered: self?.registered === true,
      winsForActivePrize: activeCounts.get(sender.userId) ?? 0,
      winsTotal: totalCounts.get(sender.userId) ?? 0,
    },
    yearTop: topTen(rowsFor(yearCounts)),
    activePrizeAllTimeTop: topTen(rowsFor(activeCounts)),
    allPrizesTop: topTen(rowsFor(totalCounts)),
    sublimeTop: topTen(players.map((player) => ({ name: plainName(player), count: player.importedAllTime }))),
    todayWinners: picks.map((pick) => ({ prize: pick.prizeTitle, name: nameOf(pick.userId) })),
  };
}
