import type { SpoilerReply } from "./reply.js";

export const ru = {
  registered: "Вы в игре.",
  alreadyRegistered: "Эй, ты уже в игре!",
  registerBeforePlay: "Сначала зарегистрируйтесь: /reg",
  needAnotherPlayer: "Нужен ещё один игрок.",
  noOneRegistered: "Пока никто не зарегистрирован.",
  addToGroup: "Эта игра только для групповых чатов.",
  help: [
    "/reg — зарегистрироваться",
    "/play — запустить розыгрыш",
    "/prize — сменить приз",
    "/stats — топ приза за текущий год",
    "/all — топ приза за всё время",
    "/total — топ по всем призам",
    "/old — старый топ из Sublime Bot",
    "/me — личная статистика",
    "/rules — правила",
  ].join("\n"),
  rules: [
    "Правила игры (только для групповых чатов):",
    "1. Зарегистрируйтесь по команде /reg",
    "2. Подождите, пока зарегистрируются все (или большинство :)",
    "3. Приз по умолчанию — «Человек дня 🌟». Создать другой приз: /prize",
    "4. Запустите розыгрыш по команде /play. Розыгрыш идёт для активного приза.",
    "5. Статистика приза: /stats и /all. Все призы вместе: /total. Старый топ Sublime: /old",
    "6. Личная статистика: /me",
    "",
    "Каждый приз разыгрывается один раз за день. Повторная команда /play покажет победителя этого приза. Другой приз можно разыграть в тот же день, если его ещё не разыгрывали.",
    "",
    "Сброс происходит каждый день в 12 часов ночи по Москве (UTC+3).",
  ].join("\n"),
  defaultPrizeWelcome: [
    "Приз по умолчанию — «Человек дня 🌟».",
    "Создать другой приз: /prize",
    "Дальше: /reg, затем /play. Правила: /rules",
  ].join("\n"),
  prizeTooLong: "Название приза должно быть не длиннее 80 символов.",
  alreadySelected: "Уже выбран",
  prizeUnavailable: "Этот приз недоступен.",
  choosePrize: "Сначала выберите приз: /prize",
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
  telegramRejected: "Ошибка: Telegram не принял сообщение. Если победитель уже выбран, повторите /play.",
  aiOff: "ИИ пока не подключён.",
  aiBusy: "ИИ сейчас перегружен. Попробуйте ещё раз.",
  aiFailed: "ИИ не ответил. Попробуйте ещё раз.",
  aiEmpty: "Напишите вопрос после упоминания бота.",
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
