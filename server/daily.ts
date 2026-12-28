/** The little of a file store that counting needs. Netlify Blobs fits it. */
export interface Counts {
  getWithMetadata(key: string, options: { type: 'json'; consistency: 'strong' }): Promise<{ data: unknown; etag?: string } | null>;
  setJSON(key: string, value: number, options: { onlyIfNew: true } | { onlyIfMatch: string }): Promise<{ modified: boolean }>;
}

const TRIES = 5;

/**
 * A daily limit shared by every copy of the server, because a host starts and stops copies as it likes.
 * If the count can't be read or saved, the answer is no: the written lines are free.
 * Things that are asked for all at once get several `piles`, so they don't keep each other from counting.
 */
export async function withinDay(counts: Counts, perDay: number, now = new Date(), piles = 1): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  try {
    for (let i = 0; i < TRIES; i++) {
      const key = piles > 1 ? `${day}-${Math.floor(Math.random() * piles)}` : day;
      const found = await counts.getWithMetadata(key, { type: 'json', consistency: 'strong' });
      const used = found ? Number(found.data) : 0;
      if (!(used < perDay / piles) || (found && !found.etag)) return false;
      // Saved only if nobody else counted in the meantime.
      const { modified } = await counts.setJSON(key, used + 1, found ? { onlyIfMatch: found.etag! } : { onlyIfNew: true });
      if (modified) return true;
    }
  } catch { /* Falls through to no. */ }
  return false;
}
