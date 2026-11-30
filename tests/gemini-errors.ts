/** Gemini's 429 as @google/genai throws it: the JSON error body is the message. */
export const geminiLimit = (quotaId: string, retryDelay?: string) => Object.assign(new Error(JSON.stringify({ error: {
  code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota.',
  details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId }] },
    ...(retryDelay ? [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay }] : []),
  ] } })), { status: 429 });
