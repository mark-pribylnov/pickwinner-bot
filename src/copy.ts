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
    "/pwprize — сменить приз",
    "/pwstats — топ приза за текущий год",
    "/pwall — топ приза за всё время",
    "/pwtotal — топ по всем призам",
    "/pwold — старый топ из Sublime Bot",
    "/pwme — личная статистика",
    "/pwrules — правила",
  ].join("\n"),
  rules: [
    "Правила игры (только для групповых чатов):",
    "1. Зарегистрируйтесь по команде /pwreg",
    "2. Подождите, пока зарегистрируются все (или большинство :)",
    "3. Приз по умолчанию — «Пидор дня». Сменить приз: /pwprize",
    "4. Запустите розыгрыш по команде /pw. Розыгрыш идёт для активного приза.",
    "5. Статистика приза: /pwstats и /pwall. Все призы вместе: /pwtotal. Старый топ Sublime: /pwold",
    "6. Личная статистика: /pwme",
    "",
    "Каждый приз разыгрывается один раз за день. Повторная команда /pw покажет победителя этого приза. Другой приз можно разыграть в тот же день, если его ещё не разыгрывали.",
    "",
    "Сброс происходит каждый день в 12 часов ночи по Москве (UTC+3).",
  ].join("\n"),
  prizeTooLong: "Название приза должно быть не длиннее 80 символов.",
  alreadySelected: "Уже выбран",
  prizeUnavailable: "Этот приз недоступен.",
  choosePrize: "Сначала выберите приз: /pwprize",
  noPrizeChosen: "Приз не выбран.",
  allPrizes: "Все призы",
  back: "Назад",
  deletePrize: "Удалить",
  deletePrizeNote: "Этот приз будет также удалён из статистики.",
  findOrCreate: "Найти или создать",
  prizeExists: "уже есть",
  prizeNew: "новый",
  checkFailed: "Не удалось проверить запрос.",
  dbDown: "База данных недоступна. Попробуйте ещё раз.",
  dbBusy: "База данных перегружена (53300). Попробуйте ещё раз.",
  telegramRejected: "Ошибка: Telegram не принял сообщение. Если победитель уже выбран, повторите /pw.",
} as const;

const maintenanceText =
  "Прямо сейчас вносятся изменения в бота. Игра недоступна. Попробуйте позже или спросите разработчика, когда он закончит.";
const maintenanceHidden = "или спросите разработчика, когда он закончит.";

export function resultLine(title: string, name: string): string {
  return `Согласно моей информации, по результатам сегодняшнего розыгрыша «${title}» — ${name}!`;
}

export function activePrizeLine(title: string): string {
  return `Активный приз: ${title}`;
}

export function prizeMenuText(title: string): string {
  return `${activePrizeLine(title)}\nПоследние призы:`;
}

export function currentPrizeLine(title: string): string {
  return `Сейчас: ${title}`;
}

export function createPrizeLabel(title: string): string {
  return `Создать «${title}»`;
}

export function deletedPrizeLine(title: string): string {
  return `Приз удалён: ${title}`;
}

export function deletePrizeQuestion(title: string): string {
  return `Удалить приз «${title}»?`;
}

export function noPrizeMenuText(): string {
  return `${ru.noPrizeChosen}\nПоследние призы:`;
}

export function maintenanceMessage(): SpoilerReply {
  const offset = maintenanceText.lastIndexOf(maintenanceHidden);
  return { kind: "spoiler", text: maintenanceText, offset, length: maintenanceHidden.length };
}
