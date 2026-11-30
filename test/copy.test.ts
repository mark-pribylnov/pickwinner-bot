import assert from "node:assert/strict";
import test from "node:test";
import { deletePrizeQuestion, deletedPrizeLine, maintenanceMessage, noPrizeMenuText, resultLine, ru } from "../src/copy.js";

test("russian copy matches the spec", () => {
  assert.equal(ru.registered, "Вы в игре.");
  assert.equal(ru.alreadyRegistered, "Эй, ты уже в игре!");
  assert.equal(ru.registerBeforePlay, "Сначала зарегистрируйтесь: /pwreg");
  assert.equal(ru.needAnotherPlayer, "Нужен ещё один игрок.");
  assert.equal(ru.noOneRegistered, "Пока никто не зарегистрирован.");
  assert.equal(ru.addToGroup, "Эта игра только для групповых чатов.");
  assert.equal(
    ru.help,
    [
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
  );
  assert.equal(
    ru.rules,
    [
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
  );
  assert.equal(
    resultLine("Пидор дня", "mark_pribylnov"),
    "Согласно моей информации, по результатам сегодняшнего розыгрыша «Пидор дня» — mark_pribylnov!",
  );
  assert.equal(ru.choosePrize, "Сначала выберите приз: /pwprize");
  assert.equal(ru.allPrizes, "Все призы");
  assert.equal(ru.noPrizeChosen, "Приз не выбран.");
  assert.equal(ru.back, "Назад");
  assert.equal(ru.deletePrize, "Удалить");
  assert.equal(ru.deletePrizeNote, "Этот приз будет также удалён из статистики.");
  assert.equal(deletedPrizeLine("Кот"), "Приз удалён: Кот");
  assert.equal(deletePrizeQuestion("Кот"), "Удалить приз «Кот»?");
  assert.equal(noPrizeMenuText(), "Приз не выбран.\nПоследние призы:");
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
