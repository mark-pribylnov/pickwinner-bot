import type { SpoilerReply } from "./reply.js";

export const ru = {
  registered: "Вы в игре.",
  alreadyRegistered: "Эй, ты уже в игре!",
  registerBeforePlay: "Сначала зарегистрируйтесь: /pwreg",
  needAnotherPlayer: "Нужен ещё один игрок.",
  noOneRegistered: "Пока никто не зарегистрирован.",
  addToGroup: "Эта игра только для групповых чатов.",
  help: [
    "/pwreg — зарегистрироваться",
    "/pw — запустить розыгрыш",
    "/pwstats — топ за текущий год",
    "/pwall — топ за всё время",
    "/pwold — старый топ из Sublime Bot",
    "/pwme — личная статистика",
    "/pwrules — правила",
  ].join("\n"),
  rules: [
    "Правила игры Пидор Дня (только для групповых чатов):",
    "1. Зарегистрируйтесь в игру по команде /pwreg",
    "2. Подождите пока зарегистрируются все (или большинство :)",
    "3. Запустите розыгрыш по команде /pw",
    "4. Просмотр статистики по команде /pwstats, /pwall, /pwold",
    "5. Личная статистика по команде /pwme",
    "",
    "Важно, розыгрыш проходит только раз в день, повторная команда выведет результат игры.",
    "",
    "Сброс розыгрыша происходит каждый день в 12 часов ночи по Москве (UTC+3).",
  ].join("\n"),
} as const;

const maintenanceText =
  "Прямо сейчас вносятся изменения в бота. Игра недоступна. Попробуйте позже или спросите разработчика, когда он закончит.";
const maintenanceHidden = "или спросите разработчика, когда он закончит.";

export function resultLine(name: string): string {
  return `Согласно моей информации, по результатам сегодняшнего розыгрыша пидор дня - ${name}!`;
}

export function maintenanceMessage(): SpoilerReply {
  const offset = maintenanceText.lastIndexOf(maintenanceHidden);
  return { kind: "spoiler", text: maintenanceText, offset, length: maintenanceHidden.length };
}
