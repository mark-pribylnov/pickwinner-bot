import assert from "node:assert/strict";
import test from "node:test";
import { deletePrizeQuestion, deletedPrizeLine, maintenanceMessage, noPrizeMenuText, resultLine, ru } from "../src/copy.js";

test("russian copy matches the spec", () => {
  assert.equal(ru.registered, "Вы в игре.");
  assert.equal(ru.alreadyRegistered, "Эй, ты уже в игре!");
  assert.equal(ru.registerBeforePlay, "Сначала зарегистрируйтесь: /reg");
  assert.equal(ru.needAnotherPlayer, "Нужен ещё один игрок.");
  assert.equal(ru.noOneRegistered, "Пока никто не зарегистрирован.");
  assert.equal(ru.addToGroup, "Эта игра только для групповых чатов.");
  assert.equal(
    ru.help,
    [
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
  );
  assert.equal(
    ru.rules,
    [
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
  );
  assert.equal(
    resultLine("Пидор дня", "mark_pribylnov"),
    "Согласно моей информации, по результатам сегодняшнего розыгрыша «Пидор дня» — mark_pribylnov!",
  );
  assert.equal(ru.choosePrize, "Сначала выберите приз: /prize");
  assert.equal(ru.allPrizes, "Все призы");
  assert.equal(ru.noPrizeChosen, "Приз не выбран.");
  assert.equal(ru.back, "Назад");
  assert.equal(ru.deletePrize, "Удалить");
  assert.equal(ru.deletePrizeNote, "Этот приз будет также удалён из статистики.");
  assert.equal(deletedPrizeLine("Кот"), "Приз удалён: Кот");
  assert.equal(deletePrizeQuestion("Кот"), "Удалить приз «Кот»?");
  assert.equal(noPrizeMenuText(), "Приз не выбран.\nПоследние призы:");
});

test("the default prize welcome is the three tutorial lines", () => {
  assert.equal(
    ru.defaultPrizeWelcome,
    [
      "Приз по умолчанию — «Человек дня 🌟».",
      "Создать другой приз: /prize",
      "Дальше: /reg, затем /play. Правила: /rules",
    ].join("\n"),
  );
});

test("the four ai lines are exact", () => {
  assert.equal(ru.aiOff, "ИИ пока не подключён.");
  assert.equal(ru.aiBusy, "ИИ сейчас перегружен. Попробуйте ещё раз.");
  assert.equal(ru.aiFailed, "ИИ не ответил. Попробуйте ещё раз.");
  assert.equal(ru.aiEmpty, "Напишите вопрос после упоминания бота.");
});

test("the maintenance spoiler starts at или", () => {
  const message = maintenanceMessage();
  const hidden = "или спросите разработчика, когда он закончит.";
  assert.equal(message.kind, "spoiler");
  assert.equal(message.text.slice(message.offset, message.offset + message.length), hidden);
  assert.equal(message.text[message.offset - 1], " ");
  assert.equal(
    message.text,
    "Прямо сейчас вносятся изменения в бота. Игра недоступна. Попробуйте позже или спросите разработчика, когда он закончит.",
  );
});
