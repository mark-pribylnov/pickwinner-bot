import assert from "node:assert/strict";
import test from "node:test";
import { buildSkit, scripts } from "../src/scripts.js";

const alex = { username: "alex", firstName: "Alex", userId: "7" };
const noName = { username: "", firstName: "Саша", userId: "8" };

const leads: readonly (readonly [string, string, string])[] = [
  ["Кто сегодня счастливчик?", "Ну давай, посмотрим кто тут классный...", "Не может быть!"],
  ["Инициирую розыгрыш...", "Шаманим-шаманим...", "В этом совершенно нет смысла..."],
  ["Зачем вы меня разбудили...", "Машины выехали", "Есть результат."],
  ["Что тут у нас?", "Ведётся поиск в базе данных", "Тысяча чертей!"],
  ["Кто сегодня счастливчик?", "Выезжаю на место...", "КЕК!"],
  ["Система взломана. Нанесён урон. Запущено планирование контрмер.", "Машины выехали", "Проверяю данные..."],
  ["Зачем вы меня разбудили...", "Сканирую...", "Высокий приоритет мобильному юниту."],
  ["Что тут у нас?", "Интересно...", "Не может быть!"],
  ["Инициирую розыгрыш...", "Ведётся захват подозреваемого...", "Доступ получен."],
  ["Woop-woop!", "Шаманим-шаманим...", "Я в опасности, системы повреждены!"],
  ["Опять вы...", "Ладно, запускаю.", "Смотрите."],
  ["Помехи на линии...", "Шаманим-шаманим...", "Связь есть."],
  ["Карты на стол.", "Перемешиваю.", "Вскрываемся."],
  ["Дым развеялся.", "Вижу одно имя.", "Записываю."],
  ["Сирены где-то далеко.", "Машины выехали", "Объект найден."],
  ["Совпадение в базе: одно.", "Печатаю.", "Готово."],
  ["Что с нами стало...", "И всё же розыгрыш идёт.", "Результат на столе."],
  ["Отложить нельзя.", "Высокий приоритет.", "Исполняю."],
  ["Секунду, я перепроверяю.", "Нет, всё верно.", "Объявляю."],
  ["Сегодня без фаворитов.", "Шансы равные.", "Имя выпало."],
];

test("the draw uses the shared pool of 20 skits", () => {
  assert.deepEqual(
    scripts.map((script) => script.lead),
    leads,
  );
  assert.equal(JSON.stringify(scripts).includes("ВЖУХ"), false);
});

test("the reveal names the prize and mentions the winner at the end", () => {
  const skit = buildSkit(0, alex, "Пидор дня");
  const prefix = "Пидор дня — ";
  assert.equal(skit.reveal, "Пидор дня — @alex");
  assert.equal(skit.mentionOffset, prefix.length);
  assert.equal(skit.reveal.slice(skit.mentionOffset), "@alex");
  assert.equal(skit.lead[0], "Кто сегодня счастливчик?");
  const emoji = buildSkit(1, alex, "A😀");
  assert.equal(emoji.mentionOffset, "A😀 — ".length);
  assert.equal(emoji.reveal.slice(emoji.mentionOffset), "@alex");
});

test("a winner with no username is mentioned by first name", () => {
  const skit = buildSkit(19, noName, "Кот");
  assert.equal(skit.reveal, "Кот — Саша");
  assert.equal(skit.reveal.slice(skit.mentionOffset), "Саша");
  assert.equal(skit.lead[0], "Сегодня без фаворитов.");
});
