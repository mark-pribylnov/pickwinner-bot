import { displayName } from "./names.js";
import type { SkitReply } from "./reply.js";

export const scripts: readonly { lead: readonly [string, string, string] }[] = [
  { lead: ["Кто сегодня счастливчик?", "Ну давай, посмотрим кто тут классный...", "Не может быть!"] },
  { lead: ["Инициирую розыгрыш...", "Шаманим-шаманим...", "В этом совершенно нет смысла..."] },
  { lead: ["Зачем вы меня разбудили...", "Машины выехали", "Есть результат."] },
  { lead: ["Что тут у нас?", "Ведётся поиск в базе данных", "Тысяча чертей!"] },
  { lead: ["Кто сегодня счастливчик?", "Выезжаю на место...", "КЕК!"] },
  {
    lead: ["Система взломана. Нанесён урон. Запущено планирование контрмер.", "Машины выехали", "Проверяю данные..."],
  },
  { lead: ["Зачем вы меня разбудили...", "Сканирую...", "Высокий приоритет мобильному юниту."] },
  { lead: ["Что тут у нас?", "Интересно...", "Не может быть!"] },
  { lead: ["Инициирую розыгрыш...", "Ведётся захват подозреваемого...", "Доступ получен."] },
  { lead: ["Woop-woop!", "Шаманим-шаманим...", "Я в опасности, системы повреждены!"] },
  { lead: ["Опять вы...", "Ладно, запускаю.", "Смотрите."] },
  { lead: ["Помехи на линии...", "Шаманим-шаманим...", "Связь есть."] },
  { lead: ["Карты на стол.", "Перемешиваю.", "Вскрываемся."] },
  { lead: ["Дым развеялся.", "Вижу одно имя.", "Записываю."] },
  { lead: ["Сирены где-то далеко.", "Машины выехали", "Объект найден."] },
  { lead: ["Совпадение в базе: одно.", "Печатаю.", "Готово."] },
  { lead: ["Что с нами стало...", "И всё же розыгрыш идёт.", "Результат на столе."] },
  { lead: ["Отложить нельзя.", "Высокий приоритет.", "Исполняю."] },
  { lead: ["Секунду, я перепроверяю.", "Нет, всё верно.", "Объявляю."] },
  { lead: ["Сегодня без фаворитов.", "Шансы равные.", "Имя выпало."] },
];

export function buildSkit(
  scriptIndex: number,
  person: { username: string; firstName: string; userId: string },
  title: string,
): SkitReply {
  const script = scripts[scriptIndex];
  if (!script) throw new Error(`script ${scriptIndex} is missing`);
  const label = displayName(person);
  const prefix = `${title} — `;
  return {
    kind: "skit",
    scriptIndex,
    lead: script.lead,
    reveal: `${prefix}${label}`,
    mentionOffset: prefix.length,
    mentionLength: label.length,
    userId: person.userId,
    mentionName: person.firstName !== "" ? person.firstName : label,
  };
}
