import { maintenanceMessage, ru } from "./copy.js";
import type { Actor } from "./game.js";
import { textReply, type Reply } from "./reply.js";

export type RouteDeps = {
  register: (actor: Actor) => Promise<Reply>;
  play: (actor: Actor) => Promise<Reply>;
  yearStats: (actor: Actor) => Promise<Reply>;
  allTimeStats: (actor: Actor) => Promise<Reply>;
  sublimeStats: (actor: Actor) => Promise<Reply>;
  totalStats: (actor: Actor) => Promise<Reply>;
  me: (actor: Actor) => Promise<Reply>;
  prize: (actor: Actor, argument: string) => Promise<Reply>;
  ask: (actor: Actor, text: string) => Promise<Reply>;
  memberLeft: (chatId: string, userId: string) => Promise<void>;
  memberJoined: (actor: Actor) => Promise<void>;
  botEntered: (chatId: string) => Promise<Reply | null>;
};

export type RouteEvent =
  | { kind: "command"; command: string; chatType: string; actor: Actor; argument?: string }
  | { kind: "mention"; chatType: string; actor: Actor; text: string }
  | { kind: "left"; chatType: string; chatId: string; userId: string }
  | { kind: "joined"; chatType: string; actor: Actor }
  | { kind: "botEntered"; chatType: string; chatId: string; oldStatus: string; newStatus: string };

const outside = new Set(["left", "kicked"]);
const inside = new Set(["creator", "administrator", "member", "restricted"]);

export function enteredFromOutside(oldStatus: string, newStatus: string): boolean {
  return outside.has(oldStatus) && inside.has(newStatus);
}

export function isGroupChat(chatType: string | undefined): boolean {
  return chatType === "group" || chatType === "supergroup";
}

export async function route(event: RouteEvent, deps: RouteDeps): Promise<Reply | null> {
  if (event.kind === "command") {
    if (event.command === "start" || event.command === "help") return textReply(ru.help);
    if (event.command === "rules") return textReply(ru.rules);
    if (!isGroupChat(event.chatType)) return textReply(ru.addToGroup);
    if (event.command === "reg") return deps.register(event.actor);
    if (event.command === "play") return deps.play(event.actor);
    if (event.command === "prize") return deps.prize(event.actor, event.argument ?? "");
    if (event.command === "stats") return deps.yearStats(event.actor);
    if (event.command === "all") return deps.allTimeStats(event.actor);
    if (event.command === "total") return deps.totalStats(event.actor);
    if (event.command === "old") return deps.sublimeStats(event.actor);
    if (event.command === "me") return deps.me(event.actor);
    return null;
  }
  if (event.kind === "mention") {
    if (!isGroupChat(event.chatType)) return null;
    return deps.ask(event.actor, event.text);
  }
  if (!isGroupChat(event.chatType)) return null;
  if (event.kind === "botEntered") {
    if (!enteredFromOutside(event.oldStatus, event.newStatus)) return null;
    return deps.botEntered(event.chatId);
  }
  if (event.kind === "left") {
    await deps.memberLeft(event.chatId, event.userId);
    return null;
  }
  await deps.memberJoined(event.actor);
  return null;
}

export async function dispatch(
  input: { maintenance: boolean; event: RouteEvent },
  deps: RouteDeps,
): Promise<Reply | null> {
  if (input.maintenance) {
    if (input.event.kind === "command" || input.event.kind === "mention") return maintenanceMessage();
    return null;
  }
  return route(input.event, deps);
}
