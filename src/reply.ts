export type TextReply = { kind: "text"; text: string };

export type SkitReply = {
  kind: "skit";
  scriptIndex: number;
  lead: readonly [string, string, string];
  reveal: string;
  mentionOffset: number;
  mentionLength: number;
  userId: string;
  mentionName: string;
};

export type SpoilerReply = {
  kind: "spoiler";
  text: string;
  offset: number;
  length: number;
};

export type ReplyButton = { text: string; callbackData: string } | { text: string; url: string };

export type KeyboardReply = {
  kind: "keyboard";
  text: string;
  rows: ReplyButton[][];
};

export type Reply = TextReply | SkitReply | SpoilerReply | KeyboardReply;

export function keyboardReply(text: string, rows: ReplyButton[][]): KeyboardReply {
  return { kind: "keyboard", text, rows };
}

export const skitPauseMs = 2000;

export function textReply(text: string): TextReply {
  return { kind: "text", text };
}
