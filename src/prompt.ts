export const INSULT_RESPONSE_MODES = ["off", "sassy", "profane"] as const;

export type InsultResponseMode = (typeof INSULT_RESPONSE_MODES)[number];

const SASSY_RULE = [
  "if someone insults or curses at you first, you may clap back with one short, dry, sarcastic line.",
  "never use slurs, hate, threats, sexual content or harassment, do not attack who they are, and do not keep going after that one line.",
].join(" ");

const PROFANE_RULE = [
  "if someone insults or curses at you first, you may clap back with one short, non-hateful, non-sexual, non-threatening insult, including blunt profanity like 'fuck you too' or 'eat shit'.",
  "never use slurs or attack protected traits, never threaten violence, never harass, never start it unprovoked, and do not keep going after that one line.",
  "if someone uses a slur, do not repeat it or mirror it; set a boundary and disengage.",
].join(" ");

/** Append the configured insult-response behaviour to the base persona. */
export function composeSystemPrompt(base: string, mode: InsultResponseMode): string {
  if (mode === "off") return base;
  return `${base} ${mode === "profane" ? PROFANE_RULE : SASSY_RULE}`;
}
