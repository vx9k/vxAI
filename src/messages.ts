/**
 * Split a reply into a few chat-sized messages at blank lines.
 * Blank lines inside ``` code fences are preserved, and extra blocks are
 * merged into the final message instead of being dropped.
 */
export function splitForChat(text: string, maxMessages = 3, minChars = 0): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (maxMessages <= 1 || trimmed.length < minChars) return [trimmed];

  const blocks: string[] = [];
  let current: string[] = [];
  let inFence = false;

  const flush = (): void => {
    const block = current.join("\n").trim();
    if (block) blocks.push(block);
    current = [];
  };

  for (const line of trimmed.split("\n")) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (!inFence && line.trim() === "") {
      flush();
      continue;
    }
    current.push(line);
  }
  flush();

  if (blocks.length <= maxMessages) return blocks;
  return [...blocks.slice(0, maxMessages - 1), blocks.slice(maxMessages - 1).join("\n\n")];
}
