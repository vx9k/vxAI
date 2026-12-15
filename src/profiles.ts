import type { FetchedUserWithProfile } from "@fluxerjs/core";
import { formatDate } from "./format.js";

const MAX_ROLES = 8;
const MAX_BIO_CHARS = 300;

/**
 * Format public profile data for chat.
 *
 * Only fields the API exposes publicly are included: no connected accounts,
 * no mutual guild IDs, no email or moderation state.
 */
export function formatUserProfile(info: FetchedUserWithProfile): string {
  const user = info.user;
  const displayName = info.member?.displayName ?? user.globalName ?? user.username;
  const lines = [
    `**${displayName}**${user.bot ? " (bot)" : ""} (@${user.username})`,
    `- id: \`${user.id}\``,
    `- account created: ${formatDate(user.createdAt)}`,
  ];

  if (info.member) {
    lines.push(`- joined this server: ${formatDate(info.member.joinedAt)}`);
    const roles = [...info.member.roles.cache.values()]
      .map((role) => (typeof role.name === "string" ? role.name.trim() : ""))
      .filter((name) => name.length > 0 && name !== "@everyone")
      .slice(0, MAX_ROLES);
    if (roles.length > 0) lines.push(`- roles: ${roles.join(", ")}`);
  }

  const profile = info.serverProfile?.userProfile ?? info.globalProfile?.userProfile ?? null;
  const bio = typeof profile?.bio === "string" ? profile.bio.trim() : "";
  if (bio) lines.push(`- bio: ${bio.slice(0, MAX_BIO_CHARS)}`);

  const pronouns = typeof profile?.pronouns === "string" ? profile.pronouns.trim() : "";
  if (pronouns) lines.push(`- pronouns: ${pronouns}`);

  return lines.join("\n");
}
