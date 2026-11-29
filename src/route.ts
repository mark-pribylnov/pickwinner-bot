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
  memberLeft: (chatId: string, userId: string) => Promise<void>;
  memberJoined: (actor: Actor) => Promise<void>;
};

export type RouteEvent =
  | { kind: "command"; command: string; chatType: string; actor: Actor; argument?: string }
  | { kind: "left"; chatType: string; chatId: string; userId: string }
  | { kind: "joined"; chatType: string; actor: Actor };

export function isGroupChat(chatType: string | undefined): boolean {
  return chatType === "group" || chatType === "supergroup";
}

export async function route(event: RouteEvent, deps: RouteDeps): Promise<Reply | null> {
  if (event.kind === "command") {
    if (event.command === "start" || event.command === "help") return textReply(ru.help);
    if (event.command === "pwrules") return textReply(ru.rules);
    if (!isGroupChat(event.chatType)) return textReply(ru.addToGroup);
    if (event.command === "pwreg") return deps.register(event.actor);
    if (event.command === "pw") return deps.play(event.actor);
    if (event.command === "pwprize") return deps.prize(event.actor, event.argument ?? "");
    if (event.command === "pwstats") return deps.yearStats(event.actor);
    if (event.command === "pwall") return deps.allTimeStats(event.actor);
    if (event.command === "pwtotal") return deps.totalStats(event.actor);
    if (event.command === "pwold") return deps.sublimeStats(event.actor);
    if (event.command === "pwme") return deps.me(event.actor);
    return null;
  }
  if (!isGroupChat(event.chatType)) return null;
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
    if (input.event.kind === "command") return maintenanceMessage();
    return null;
  }
  return route(input.event, deps);
}
