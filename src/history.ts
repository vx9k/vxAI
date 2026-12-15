import type { StoredMessage } from "./memory.js";

const STALE_CAPABILITY_DENIAL = [
  /(?:can'?t|cannot|can not|unable to|don'?t|do not)\b.{0,70}\b(?:send|view|see|read|attach|embed|show|display)\b.{0,35}\b(?:image|images|picture|pictures|photo|photos|attachment|attachments)\b/i,
  /(?:no|without)\b.{0,35}\b(?:image|images|vision|attachment|attachments)\b.{0,35}\b(?:support|access|capability|ability)\b/i,
  /(?:don'?t|do not)\b.{0,25}\b(?:have|got)\b.{0,25}\b(?:access|ability)\b.{0,35}\b(?:image|images|vision|attachment|attachments)\b/i,
];

/** Detect stale assistant claims that contradict the bot's current capabilities. */
export function isStaleCapabilityClaim(content: string): boolean {
  return STALE_CAPABILITY_DENIAL.some((pattern) => pattern.test(content));
}

/**
 * Drop old assistant denials about image sending/vision so they do not poison
 * later replies. User messages and all other assistant messages are kept.
 */
export function filterStaleCapabilityClaims(messages: StoredMessage[]): StoredMessage[] {
  return messages.filter(
    (message) => message.role !== "assistant" || !isStaleCapabilityClaim(message.content),
  );
}
