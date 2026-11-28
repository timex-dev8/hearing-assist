import { liveToken } from './_lib/gemini.js';
import { handle } from './_lib/http.js';

// Hands the browser a one-session token for live captions. The body is ignored.
// A token is worth a whole live session, so a missing Origin (curl, bots) is refused too:
// a browser on this site always sends one with a POST.
export const POST = handle(1_000, () => liveToken(), 'Live captions are unavailable right now.', { requireOrigin: true });
