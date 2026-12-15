/** A user reference, narrowed to what the bot needs to name someone. */
export interface MentionUser {
  id: string;
  username: string;
  globalName?: string | null;
}

const MAX_NAME_LENGTH = 40;

/** Single-line, length-bounded display name: global name first, then username. */
export function displayNameOf(user: MentionUser): string {
  const raw = `${user.globalName ?? ""}`.trim() || `${user.username ?? ""}`.trim();
  const clean = raw.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  const fallback = clean || "unknown";
  return fallback.length > MAX_NAME_LENGTH
    ? `${fallback.slice(0, MAX_NAME_LENGTH - 1)}…`
    : fallback;
}

/**
 * Replace `<@id>` / `<@!id>` and `<@&id>` markup with readable names.
 * Mention markup is opaque to the model, which is why it asks "who is that".
 */
export function resolveMentions(
  content: string,
  users: readonly MentionUser[] = [],
  roles: ReadonlyMap<string, string> = new Map(),
): string {
  if (!content) return content;

  const byUser = new Map<string, string>();
  for (const user of users) {
    byUser.set(user.id, `@${displayNameOf(user)}`);
  }

  return content
    .replace(/<@&(\w+)>/g, (_match, id: string) => {
      const name = roles.get(id);
      return name ? `@${name}` : "@a role";
    })
    .replace(/<@!?(\w+)>/g, (_match, id: string) => byUser.get(id) ?? "@someone");
}
