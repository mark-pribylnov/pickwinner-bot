export type MentionEntity = { type: string; offset: number; length: number };

export function botQuestion(
  message: { text: string; entities?: readonly MentionEntity[] },
  botUsername: string,
): string | null {
  const username = botUsername.replace(/^@/, "").toLowerCase();
  if (username === "") return null;

  const entities = message.entities ?? [];
  if (entities.some((entity) => entity.type === "bot_command" && entity.offset === 0)) return null;

  const needle = `@${username}`;
  const mentions = entities
    .filter(
      (entity) =>
        entity.type === "mention" &&
        message.text.slice(entity.offset, entity.offset + entity.length).toLowerCase() === needle,
    )
    .sort((a, b) => b.offset - a.offset);
  if (mentions.length === 0) return null;

  let text = message.text;
  for (const mention of mentions) {
    text = text.slice(0, mention.offset) + text.slice(mention.offset + mention.length);
  }
  return text.replace(/\s+/g, " ").trim();
}
