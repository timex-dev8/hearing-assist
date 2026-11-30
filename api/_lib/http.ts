import { InputError, ModelError, SetupError } from './assistant.js';
import { quotaOf } from './quota.js';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

/** Only this site's own pages may call the API from a browser. */
function sameOrigin(request: Request, required: boolean) {
  const origin = request.headers.get('origin');
  if (!origin) return !required;
  try { return new URL(origin).host === (request.headers.get('x-forwarded-host') ?? request.headers.get('host')); }
  catch { return false; }
}

/** Wrap a JSON POST handler with origin, size and error handling. */
export function handle(limitBytes: number, run: (body: any) => Promise<unknown>, failure: string, { requireOrigin = false } = {}) {
  return async (request: Request) => {
    if (request.method !== 'POST') return json(405, { error: 'Use POST.' });
    if (!sameOrigin(request, requireOrigin)) return json(403, { error: 'This site is not allowed to use the service.' });
    const length = Number(request.headers.get('content-length') ?? 0);
    if (length > limitBytes) return json(413, { error: 'The request is too large.' });
    try {
      const raw = await request.text();
      if (raw.length > limitBytes) return json(413, { error: 'The request is too large.' });
      let body: unknown;
      try { body = JSON.parse(raw); } catch { throw new InputError('Expected a JSON request.'); }
      return json(200, await run(body));
    } catch (error) {
      if (error instanceof InputError) return json(400, { error: error.message });
      if (error instanceof ModelError) return json(502, { error: error.message });
      if (error instanceof SetupError) { console.error(error.message); return json(503, { error: 'The AI isn’t set up on this server yet (no API key).' }); }
      console.error(error instanceof Error ? error.message : error); // includes Google's quota id, for the logs
      // Gemini's free tier counts requests per minute and per day: tell the browser which, and how long to wait.
      const quota = quotaOf(error);
      if (quota?.daily) return json(429, { error: 'Clarity has used today’s free AI allowance. Notes and answers will work again tomorrow.', daily: true });
      if (quota) {
        const retryAfter = quota.retryAfter ?? 60;
        return json(429, { error: 'The AI is busy right now. Trying again in a moment.', daily: false, retryAfter }, { 'Retry-After': String(retryAfter) });
      }
      // Google's error number (never its message) tells a rejected request or a wrong model name apart from an outage.
      const status = (error as { status?: unknown })?.status;
      if (typeof status === 'number' && status >= 500)
        return json(503, { error: `Google’s AI is overloaded right now. Your transcript is saved. Try again in a few minutes. (Google error ${status})` });
      return json(503, { error: typeof status === 'number' ? `${failure} (Google error ${status})` : failure });
    }
  };
}
