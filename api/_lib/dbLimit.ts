/**
 * Time limits for what the map asks the database. The utility records come from their publishers, so a database that is
 * slow to answer must not hold them back: the map goes on with what it already knows, and leaves the database alone for
 * a minute, so signing in and saved work come first.
 */
export const DB_READ_LIMIT = 2500;
const REST = 60_000;
let restUntil = 0;
export const dbResting = () => Date.now() < restUntil;

/** The answer, or 'slow' when it takes longer than `ms`. The question goes on, so a late answer can still be used. */
export async function answerWithin<T>(answer: PromiseLike<T>, ms = DB_READ_LIMIT): Promise<T | 'slow'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([answer, new Promise<'slow'>((r) => { timer = setTimeout(() => r('slow'), ms); })]); } finally { clearTimeout(timer); }
}

/** A small read for the map. 'slow' when there is no answer in time, and at once for the minute after that. */
export async function mapRead<T>(ask: () => PromiseLike<T>): Promise<T | 'slow'> {
  if (dbResting()) return 'slow';
  const r = await answerWithin(ask());
  if (r === 'slow') restUntil = Date.now() + REST;
  return r;
}
