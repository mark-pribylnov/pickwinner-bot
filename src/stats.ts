import { ru } from "./copy.js";
import { plainName } from "./names.js";

export function formatBoard(
  header: string,
  rows: readonly { name: string; count: number }[],
  participants: number,
): string {
  const ranked = [...rows]
    .filter((row) => row.count > 0)
    .sort((left, right) => {
      if (right.count !== left.count) return right.count - left.count;
      return left.name.localeCompare(right.name, "ru", { sensitivity: "base" });
    })
    .slice(0, 10)
    .map((row, index) => `${index + 1}. ${row.name} — ${row.count} раз(а)`);
  const body = ranked.length > 0 ? `${ranked.join("\n")}\n` : "";
  return `${header}\n${body}\nВсего участников — ${participants}`;
}

export function meLine(
  person: { username: string; firstName: string; userId: string },
  title: string,
  prizeCount: number,
  totalCount: number,
): string {
  const name = person.username !== "" ? `@${person.username}` : plainName(person);
  return `${name}, «${title}» — ${prizeCount} раз.\nПо всем призам вместе — ${totalCount} раз.`;
}

export function yearHeader(title: string): string {
  return `Топ-10 за текущий год — ${title}:`;
}

export function allTimeHeader(title: string): string {
  return `Топ-10 за всё время — ${title}:`;
}

export const totalHeader = "Топ-10 за всё время — все призы вместе:\nЗдесь сложены победы во всех призах.";
export const sublimeHeader = "Топ-10 пидоров Sublime за все время:";
export const sublimeNote =
  "Это статистика старого бота Sublime. Эти числа не учитываются в статистике Pickwinner.";

export function emptyBoard(players: readonly unknown[]): string | null {
  return players.length === 0 ? ru.noOneRegistered : null;
}
