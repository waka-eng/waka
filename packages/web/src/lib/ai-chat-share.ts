/**
 * ═══ A CHAT WITH AN AI, SAVED AS WHAT IT IS ═══
 *
 * The founder's answer on where people save today (2026-12-09): inside AI
 * chats first. A chat copied or shared out of ChatGPT, Claude or Gemini
 * arrives as one block in which the person's lines and the AI's lines are
 * labelled ("You said:" / "ChatGPT said:"). Kept as one block, the AI's
 * paragraphs would count as the person's own words, and everything WAKA
 * reads from a save (its language, what it is to them, the signals, the
 * principles) would be reading a model's voice as theirs.
 *
 * So the person's lines stay plain and the AI's become quotes: "> " lines,
 * the notepad's own quote block, which the API never counts as the
 * person's voice (`unquoted`, save-reaction-material.ts). Nothing is
 * dropped and nothing reworded: the labels go, every line stays.
 *
 * Only text that names an AI speaker is touched. Anything else is returned
 * as null and kept exactly as it came.
 */
const PERSON = /^(?:you said|you|user|me|나의 말|나)\s*[:：]\s*(.*)$/iu;
const AI = /^(?:(?:chatgpt|claude|gemini|copilot|perplexity|grok|assistant)(?:\s+said)?|chatgpt의 말|claude의 말|gemini의 말)\s*[:：]\s*(.*)$/iu;

/** The chat with the AI's lines quoted, or null when the text is not a labelled AI chat. */
export function aiChatText(text: string): string | null {
  const lines = text.replace(/\r\n?/gu, '\n').split('\n');
  if (!lines.some(line => AI.test(line.trim()))) return null;
  const turns: Array<{ ai: boolean; lines: string[] }> = [];
  let current: { ai: boolean; lines: string[] } | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    const ai = AI.exec(line);
    const person = ai ? null : PERSON.exec(line);
    if (ai || person) {
      current = { ai: Boolean(ai), lines: [] };
      turns.push(current);
      const rest = (ai ?? person)![1]!.trim();
      if (rest) current.lines.push(rest);
      continue;
    }
    if (!current) { current = { ai: false, lines: [] }; turns.push(current); }
    if (line) current.lines.push(line);
  }
  const blocks = turns.filter(turn => turn.lines.length)
    .map(turn => turn.lines.map(line => (turn.ai ? `> ${line}` : line)).join('\n'));
  return blocks.length ? blocks.join('\n\n') : null;
}
