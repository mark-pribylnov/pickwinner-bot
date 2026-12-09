import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Bot, webhookCallback, type Api, type Context } from "grammy";
import type { Pool } from "pg";
import { ask as askAssistant } from "./assistant.js";
import type { AiConfig } from "./config.js";
import { maintenanceMessage } from "./copy.js";
import { migrateChat } from "./db.js";
import { deliver } from "./deliver.js";
import { logFailure, reportFailure } from "./failure.js";
import {
  allTimeStats,
  botEntered as announceDefaultPrize,
  choosePrize,
  meStats,
  memberJoined,
  memberLeft,
  play,
  prizeCommand,
  register,
  sublimeStats,
  totalStats,
  yearStats,
  type Actor,
} from "./game.js";
import type { MemberView } from "./members.js";
import { botQuestion } from "./mentions.js";
import { prizeApi, prizePage } from "./prize-screen.js";
import type { Reply } from "./reply.js";
import { dispatch, type RouteEvent } from "./route.js";

export const commandMenu = [
  { command: "play", description: "Запустить розыгрыш" },
  { command: "reg", description: "Зарегистрироваться" },
  { command: "prize", description: "Сменить приз" },
  { command: "stats", description: "Топ приза за текущий год" },
  { command: "all", description: "Топ приза за всё время" },
  { command: "total", description: "Топ по всем призам" },
  { command: "old", description: "Старый топ из Sublime Bot" },
  { command: "me", description: "Личная статистика" },
  { command: "rules", description: "Правила игры" },
] as const;

const inGroup = new Set(["creator", "administrator", "member", "restricted"]);

export function memberViewFromStatus(
  status: string,
  user: { username?: string; first_name?: string },
  options?: { isMember?: boolean },
): MemberView {
  const username = user.username ?? "";
  const firstName = user.first_name ?? "";
  if (status === "left" || status === "kicked") return { state: "out", username, firstName };
  if (status === "restricted" && options?.isMember === false) return { state: "out", username, firstName };
  if (inGroup.has(status)) return { state: "in", username, firstName };
  return { state: "unknown", username, firstName };
}

export function telegramId(id: string): number | null {
  if (!/^-?\d+$/.test(id)) return null;
  const value = Number(id);
  if (!Number.isSafeInteger(value) || String(value) !== id) return null;
  return value;
}

export type BotDeps = {
  pool: Pool;
  botToken: string;
  databaseUrl: string;
  ai: AiConfig | null;
  randomIndex: (length: number) => number;
  scriptIndex: (length: number) => number;
  now: () => Date;
  maintenance: boolean;
};

export function createBot(token: string, deps: BotDeps): Bot {
  const bot = new Bot(token);
  const depsFor = (chatId: string) => routeDeps(deps, bot.api, chatId, bot.botInfo?.username ?? "");
  const handle = (event: RouteEvent, chatId: string) =>
    dispatch({ maintenance: deps.maintenance, event }, depsFor(chatId));

  for (const command of ["start", "help", "reg", "play", "prize", "stats", "all", "total", "old", "me", "rules"] as const) {
    bot.command(command, async (ctx) => {
      await reply(ctx, deps, command, async () => {
        if (!ctx.chat || !ctx.from) return null;
        return handle(
          {
            kind: "command",
            command,
            chatType: ctx.chat.type,
            actor: actorFrom(ctx.chat.id, ctx.from),
            argument: typeof ctx.match === "string" ? ctx.match : "",
          },
          String(ctx.chat.id),
        );
      });
    });
  }

  bot.on("message:entities:mention", async (ctx) => {
    await reply(ctx, deps, "mention", async () => {
      if (!ctx.chat || !ctx.from || ctx.from.is_bot || !ctx.message?.text) return null;
      const text = botQuestion({ text: ctx.message.text, entities: ctx.message.entities }, ctx.me.username ?? "");
      if (text === null) return null;
      return handle(
        { kind: "mention", chatType: ctx.chat.type, actor: actorFrom(ctx.chat.id, ctx.from), text },
        String(ctx.chat.id),
      );
    });
  });

  bot.on("message:left_chat_member", async (ctx) => {
    await reply(ctx, deps, "left", async () => {
      const user = ctx.message?.left_chat_member;
      if (!ctx.chat || !user) return null;
      return handle(
        {
          kind: "left",
          chatType: ctx.chat.type,
          chatId: String(ctx.chat.id),
          userId: String(user.id),
        },
        String(ctx.chat.id),
      );
    });
  });

  bot.on("message:new_chat_members", async (ctx) => {
    await reply(ctx, deps, "joined", async () => {
      if (!ctx.chat) return null;
      for (const user of ctx.message?.new_chat_members ?? []) {
        await handle(
          { kind: "joined", chatType: ctx.chat.type, actor: actorFrom(ctx.chat.id, user) },
          String(ctx.chat.id),
        );
      }
      return null;
    });
  });

  bot.on("message:migrate_to_chat_id", async (ctx) => {
    await moveChat(deps.maintenance, deps.pool, ctx.chat?.id, ctx.message?.migrate_to_chat_id);
  });

  bot.on("message:migrate_from_chat_id", async (ctx) => {
    await moveChat(deps.maintenance, deps.pool, ctx.message?.migrate_from_chat_id, ctx.chat?.id);
  });

  if (deps.maintenance) {
    // A command with no handler above still gets the maintenance line.
    bot.on("message:entities:bot_command", async (ctx) => {
      await reply(ctx, deps, "command", async () => {
        const entity = ctx.message.entities.find((item) => item.type === "bot_command" && item.offset === 0);
        if (!entity || !ctx.chat || !ctx.from) return null;
        const [name = "", target] = ctx.message.text.slice(1, entity.length).split("@");
        if (target !== undefined && target.toLowerCase() !== (ctx.me.username ?? "").toLowerCase()) return null;
        return handle(
          { kind: "command", command: name, chatType: ctx.chat.type, actor: actorFrom(ctx.chat.id, ctx.from) },
          String(ctx.chat.id),
        );
      });
    });
  }

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    if (!data.startsWith("prize:")) {
      try {
        await ctx.answerCallbackQuery();
      } catch (error) {
        logFailure({
          action: "prize-callback",
          chatId: ctx.chat ? String(ctx.chat.id) : "",
          userId: ctx.from ? String(ctx.from.id) : "",
          error,
        });
      }
      return;
    }
    if (!ctx.chat || !ctx.from) {
      try {
        await ctx.answerCallbackQuery();
      } catch (error) {
        logFailure({ action: "prize-callback", chatId: "", userId: "", error });
      }
      return;
    }
    const actor = actorFrom(ctx.chat.id, ctx.from);
    if (deps.maintenance) {
      try {
        await ctx.answerCallbackQuery();
        await deliver(
          maintenanceMessage(),
          async (text, extra) => {
            await ctx.reply(text, extra);
          },
          () => Promise.resolve(),
        );
      } catch (error) {
        await reportFailure(error, failureContext(deps, ctx, "prize-callback"), async (text) => {
          await ctx.reply(text);
        });
      }
      return;
    }
    try {
      const result = await choosePrize(deps.pool, actor, data.slice("prize:".length));
      if (result.toast) await ctx.answerCallbackQuery({ text: result.toast });
      else await ctx.answerCallbackQuery();
      if (result.post) {
        await deliver(
          result.post,
          async (text, extra) => {
            await ctx.reply(text, extra);
          },
          () => Promise.resolve(),
          null,
        );
      }
    } catch (error) {
      try {
        await ctx.answerCallbackQuery();
      } catch (answerError) {
        logFailure({ action: "prize-callback", chatId: actor.chatId, userId: actor.userId, error: answerError });
      }
      await reportFailure(error, failureContext(deps, ctx, "prize-callback"), async (text) => {
        await ctx.reply(text);
      });
    }
  });

  bot.on("my_chat_member", async (ctx) => {
    // Removing the bot keeps the saved rows.
    await reply(ctx, deps, "bot-entered", async () => {
      if (!ctx.chat || !ctx.myChatMember) return null;
      return handle(
        {
          kind: "botEntered",
          chatType: ctx.chat.type,
          chatId: String(ctx.chat.id),
          oldStatus: ctx.myChatMember.old_chat_member.status,
          newStatus: ctx.myChatMember.new_chat_member.status,
        },
        String(ctx.chat.id),
      );
    });
  });

  return bot;
}

const allowedUpdates = ["message", "callback_query", "my_chat_member"] as const;

export async function startBot(bot: Bot): Promise<void> {
  await bot.api.setMyCommands([...commandMenu]);
  await bot.start({
    allowed_updates: [...allowedUpdates],
  });
}

export type WebhookListen = {
  secret: string;
  port: number;
  url: string | null;
};

export type PrizeHttp = {
  pool: Pool;
  botToken: string;
  databaseUrl: string;
  maintenance: boolean;
  sendAnnouncement: (chatId: string, text: string) => Promise<void>;
};

export async function startWebhook(bot: Bot, options: WebhookListen, prize?: PrizeHttp): Promise<Server> {
  await bot.api.setMyCommands([...commandMenu]);
  const handle = webhookCallback(bot, "http", {
    secretToken: options.secret,
    timeoutMilliseconds: 50_000,
  });
  const server = createServer((req, res) => {
    void receive(handle, req, res, prize);
  });
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error);
    server.once("error", onError);
    server.listen(options.port, "0.0.0.0", () => {
      server.off("error", onError);
      resolve();
    });
  });
  if (options.url) {
    await bot.api.setWebhook(options.url, {
      secret_token: options.secret,
      allowed_updates: [...allowedUpdates],
    });
  }
  return server;
}

async function receive(
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  req: IncomingMessage,
  res: ServerResponse,
  prize?: PrizeHttp,
): Promise<void> {
  const path = (req.url ?? "").split("?")[0];
  try {
    if (req.method === "GET" && path === "/") {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end("ok");
      return;
    }
    if (prize && req.method === "GET" && path === "/prize") {
      res
        .writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
        .end(prizePage(prize.maintenance));
      return;
    }
    if (prize && req.method === "POST" && path === "/prize") {
      const rawBody = await readBody(req);
      const body = await prizeApi({ ...prize, rawBody });
      res
        .writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" })
        .end(JSON.stringify(body));
      return;
    }
    if (req.method === "POST" && path === "/telegram") {
      await handle(req, res);
      return;
    }
    if (!res.headersSent) res.writeHead(404).end();
  } catch (error) {
    logFailure({
      action: "webhook",
      chatId: "",
      userId: "",
      error: error instanceof Error ? error : new Error("webhook failed"),
    });
    if (!res.headersSent) res.writeHead(500).end();
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 65_536) throw new Error("body too large");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function routeDeps(deps: BotDeps, api: Api, chatId: string, botUsername: string) {
  return {
    register: (actor: Actor) => register(deps.pool, actor),
    play: (actor: Actor) =>
      play(deps.pool, actor, {
        now: deps.now(),
        randomIndex: deps.randomIndex,
        scriptIndex: deps.scriptIndex,
        lookup: (userId) => lookupMember(api, chatId, userId),
      }),
    yearStats: (actor: Actor) => yearStats(deps.pool, actor, deps.now()),
    allTimeStats: (actor: Actor) => allTimeStats(deps.pool, actor),
    totalStats: (actor: Actor) => totalStats(deps.pool, actor),
    sublimeStats: (actor: Actor) => sublimeStats(deps.pool, actor),
    me: (actor: Actor) => meStats(deps.pool, actor),
    prize: (actor: Actor, argument: string) => prizeCommand(deps.pool, actor, argument, botUsername),
    ask: (actor: Actor, text: string) => askAssistant(deps.pool, deps.ai, actor, text, deps.now()),
    memberLeft: (id: string, userId: string) => memberLeft(deps.pool, id, userId),
    memberJoined: (actor: Actor) => memberJoined(deps.pool, actor),
    botEntered: (id: string) => announceDefaultPrize(deps.pool, id),
  };
}

async function lookupMember(api: Api, chatId: string, userId: string): Promise<MemberView> {
  const numericChat = telegramId(chatId);
  const numericUser = telegramId(userId);
  if (numericChat === null || numericUser === null) {
    return { state: "unknown", username: "", firstName: "" };
  }
  try {
    const member = await api.getChatMember(numericChat, numericUser);
    const isMember = "is_member" in member ? member.is_member : undefined;
    return memberViewFromStatus(member.status, member.user, { isMember });
  } catch (error) {
    logFailure({ action: "membership", chatId, userId, error });
    return { state: "unknown", username: "", firstName: "" };
  }
}

function actorFrom(
  chatId: number | string,
  user: { id: number; username?: string; first_name: string },
): Actor {
  return {
    chatId: String(chatId),
    userId: String(user.id),
    username: user.username ?? "",
    firstName: user.first_name ?? "",
  };
}

export async function moveChat(
  maintenance: boolean,
  pool: Pool,
  fromId: number | undefined,
  toId: number | undefined,
): Promise<void> {
  if (maintenance) return;
  if (fromId === undefined || toId === undefined) return;
  try {
    await migrateChat(pool, String(fromId), String(toId));
  } catch (error) {
    logFailure({
      action: "migrate-chat",
      chatId: String(fromId ?? ""),
      userId: "",
      error: error instanceof Error ? error : new Error("chat migration failed"),
    });
  }
}

function failureContext(deps: BotDeps, ctx: Context, action: string) {
  return {
    action,
    chatId: ctx.chat ? String(ctx.chat.id) : "",
    userId: ctx.from ? String(ctx.from.id) : "",
    token: deps.botToken,
    databaseUrl: deps.databaseUrl,
    aiKey: deps.ai?.apiKey ?? "",
  };
}

async function reply(ctx: Context, deps: BotDeps, action: string, run: () => Promise<Reply | null>): Promise<void> {
  try {
    const result = await run();
    await deliver(
      result,
      async (text, extra) => {
        await ctx.reply(text, extra);
      },
      (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      result?.kind === "skit" ? telegramId(result.userId) : null,
    );
  } catch (error) {
    await reportFailure(error, failureContext(deps, ctx, action), async (text) => {
      await ctx.reply(text);
    });
  }
}
