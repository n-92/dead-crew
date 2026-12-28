/** How a line is tidied, named and spoken. The game, the server and the recorder all have to agree on this. */
export type Voiced = 'juno' | 'mika' | 'boss';
/** How a line is acted. The crew and the Landlord each have their own. */
export type Mood = 'cheer' | 'warn' | 'laugh' | 'dry' | 'moan' | 'warm' | 'pompous' | 'furious' | 'panic' | 'gloat' | 'sulk';
export interface Spoken { speaker: Voiced; line: string; mood: Mood }
const LONGEST_LINE = 110;

/** One short line of plain text, whatever came in. */
export function tidy(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = raw.replace(/\s+/g, ' ').trim();
  if (text.length <= LONGEST_LINE) return text;
  return `${text.slice(0, LONGEST_LINE).replace(/\s+\S*$/, '')}…`;
}

/** Names the recording of a line. The same words from the same speaker always get the same name. */
export function lineKey(speaker: Voiced, line: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (const c of line) {
    const code = c.codePointAt(0)!;
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x5bd1e995);
  }
  return `${speaker}-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** What the voice reads: shouted words would otherwise be spelled out letter by letter. */
export const spokenForm = (line: string): string => line.replace(/[’‘]/g, '\'').replace(/\b[A-Z]{2,}\b/g, (word) => word.toLowerCase()).replace(/…/g, '...');
