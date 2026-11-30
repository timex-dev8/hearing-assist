/**
 * Gemini's free tier caps requests per minute and per day. Its 429 says which cap ran out and how long
 * to wait (@google/genai puts Google's JSON error body in the message), so the app can wait instead of failing.
 */
export type Quota = { daily: boolean; retryAfter?: number };

export function quotaOf(error: unknown): Quota | null {
  if ((error as { status?: number })?.status !== 429) return null;
  let details: { quotaId?: string; violations?: { quotaId?: string }[]; retryDelay?: string }[] = [];
  try { details = JSON.parse((error as Error).message)?.error?.details ?? []; } catch { /* not Google's JSON */ }
  const ids = details.flatMap(d => d.violations?.map(v => v.quotaId ?? '') ?? []);
  const delay = details.find(d => typeof d.retryDelay === 'string')?.retryDelay;
  const seconds = delay ? Math.ceil(parseFloat(delay)) : NaN;
  return { daily: ids.some(id => /PerDay/i.test(id)), retryAfter: Number.isFinite(seconds) ? seconds : undefined };
}

/**
 * Waits out one short per-minute limit on the server (a refused request isn't billed). With `retryOverloaded`,
 * an overloaded model (503) gets one more try after a short pause: worth it for a tiny caption clip, not for notes,
 * where a second try would spend the credits twice.
 */
export async function withQuotaRetry<T>(call: () => Promise<T>, { maxWaitS, retryOverloaded = false, sleep = (ms: number) => new Promise(r => setTimeout(r, ms)) }:
  { maxWaitS: number; retryOverloaded?: boolean; sleep?: (ms: number) => Promise<unknown> }): Promise<T> {
  try { return await call(); }
  catch (error) {
    if (retryOverloaded && (error as { status?: number })?.status === 503) { await sleep(2_000); return call(); }
    const quota = quotaOf(error);
    if (!quota || quota.daily || quota.retryAfter === undefined || quota.retryAfter > maxWaitS) throw error;
    await sleep(quota.retryAfter * 1000);
    return call();
  }
}
