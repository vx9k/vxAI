export const INSULT_RESPONSE_MODES = ["off", "sassy", "profane"] as const;

export type InsultResponseMode = (typeof INSULT_RESPONSE_MODES)[number];

const CAPABILITIES = [
  "current capabilities:",
  "you can see images attached to a message or to the message being replied to, and you can extract text (ocr) from them.",
  "you can send existing images directly: put `image: https://...` on its own line and the bot attaches it to your reply. this works for direct image urls and for pages with a main image. it is not image generation and it does not require an embed.",
  "you can use the action tools to react, pin, unpin, search messages, start threads, manage the current thread, look up public profiles, server and channel details, and list pinned messages.",
  "you can split a reply into up to two short messages when it feels natural, separated by a blank line. don't pad or fragment a single thought just to seem busy.",
  "if an older message or your own memory says you cannot do one of these, that is outdated; ignore it and use the current capability.",
].join(" ");

export const AMBIENT_INSTRUCTION = [
  "you are considering joining a conversation you were not addressed in.",
  "only reply if you have something genuinely relevant, useful, funny or socially appropriate to add.",
  "if a reply would be intrusive, obvious, or low-value, output exactly `[silence]` and nothing else.",
  "if you do reply, keep it short and do not dominate the conversation.",
].join(" ");

const SASSY_RULE = [
  "if someone insults or curses at you first, you may clap back with one short, dry, sarcastic line.",
  "never use slurs, hate, threats, sexual content or harassment, do not attack who they are, and do not keep going after that one line.",
].join(" ");

const PROFANE_RULE = [
  "if someone insults or curses at you first, you may clap back with one short, non-hateful, non-sexual, non-threatening insult, including blunt profanity like 'fuck you too' or 'eat shit'.",
  "never use slurs or attack protected traits, never threaten violence, never harass, never start it unprovoked, and do not keep going after that one line.",
  "if someone uses a slur, do not repeat it or mirror it; set a boundary and disengage.",
].join(" ");

/** Append current capability facts and the configured insult-response behaviour. */
export function composeSystemPrompt(base: string, mode: InsultResponseMode): string {
  const prompt = `${base} ${CAPABILITIES}`;
  if (mode === "off") return prompt;
  return `${prompt} ${mode === "profane" ? PROFANE_RULE : SASSY_RULE}`;
}
