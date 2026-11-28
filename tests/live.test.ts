import { test } from 'vitest';
import assert from 'node:assert/strict';
import { LiveTranscriber, liveUpdate, type LiveDeps } from '../src/capture/live';
import { empty, finish } from '../src/capture/transcript';
import { FRAME } from '../src/capture/recorder';

const speech = () => Float32Array.from({ length: FRAME }, (_, i) => 0.3 * Math.sin(i / 5));
const quiet = () => new Float32Array(FRAME);

test('interim text shows as a live line that updates in place; final text fixes it with its start time', () => {
  let t = liveUpdate(empty(), { serverContent: { interimInputTranscription: { text: 'So in pure' } } }, 1000);
  t = liveUpdate(t, { serverContent: { interimInputTranscription: { text: 'So in pure water' } } }, 1600);
  assert.deepEqual(finish(t), [{ text: 'So in pure water', at: 1000 }]);
  t = liveUpdate(t, { serverContent: { inputTranscription: { text: 'So in pure water, the cell swells.' } } }, 2400);
  assert.deepEqual(t.final, [{ text: 'So in pure water, the cell swells.', at: 1000 }]);
  assert.equal(t.partial, null);
});

test('messages without words change nothing', () => {
  const t = empty();
  assert.equal(liveUpdate(t, { serverContent: { interimInputTranscription: { text: '  ' } } }, 0), t);
  assert.equal(liveUpdate(t, { setupComplete: {} }, 0), t);
});

/** A stand-in for Gemini: records what was sent, lets the test push server messages. */
function fakeGemini({ failConnects = 0 } = {}) {
  const sessions: { sent: any[]; handle?: string; message: (m: any) => void; close: () => void; closed: boolean }[] = [];
  let tokens = 0;
  let failures = failConnects;
  const deps: LiveDeps = {
    getToken: async () => ({ token: 'auth_tokens/' + ++tokens, model: 'm' }),
    connect: async ({ handle, onMessage, onClose }) => {
      if (failures-- > 0) throw new Error('socket refused');
      const s = { sent: [] as any[], handle, message: onMessage, close: onClose, closed: false };
      sessions.push(s);
      return { sendRealtimeInput: (x: any) => { s.sent.push(x); }, close: () => { s.closed = true; } };
    },
  };
  return { deps, sessions, tokens: () => tokens };
}

test('streams 100 ms PCM frames, and tells Gemini when the room goes quiet so it finishes the line', async () => {
  const g = fakeGemini();
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {} }, g.deps);
  await live.start();
  live.push(speech());
  const audio = g.sessions[0].sent[0].audio;
  assert.equal(audio.mimeType, 'audio/pcm;rate=16000');
  assert.equal(Buffer.from(audio.data, 'base64').length, 3200);
  for (let i = 0; i < 12; i++) live.push(quiet()); // 1.2 s of quiet
  assert.equal(g.sessions[0].sent.filter(x => x.audioStreamEnd).length, 1, 'one end-of-speech signal per pause');
});

test('when Gemini says goodbye, it reconnects with the resumption handle and sends the audio from the gap', async () => {
  const g = fakeGemini();
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {} }, g.deps);
  await live.start();
  g.sessions[0].message({ sessionResumptionUpdate: { resumable: true, newHandle: 'resume-1' } });
  g.sessions[0].message({ goAway: { timeLeft: '5s' } });
  live.push(speech()); live.push(speech()); // spoken while reconnecting
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(g.sessions.length, 2);
  assert.equal(g.sessions[1].handle, 'resume-1');
  assert.equal(g.tokens(), 2, 'a fresh token for the new connection');
  assert.equal(g.sessions[1].sent.filter(x => x.audio).length, 2, 'no audio lost in the gap');
  assert.ok(g.sessions[0].closed);
});

test('if Gemini can’t be reached twice in a row, it gives up so captions fall back to clips', async () => {
  const g = fakeGemini({ failConnects: 2 });
  let failed = 0;
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => { failed++; } }, g.deps, { backoffMs: 0 });
  await assert.rejects(live.start());
  assert.equal(failed, 0, 'start() itself reports the failure');

  const g2 = fakeGemini();
  const live2 = new LiveTranscriber({ onMessage: () => {}, onFail: () => { failed++; } }, g2.deps, { backoffMs: 0 });
  await live2.start();
  g2.deps.connect = async () => { throw new Error('down'); };
  g2.sessions[0].close(); // the socket drops mid-session
  await new Promise(r => setTimeout(r, 20));
  assert.equal(failed, 1);
});

test('stopping flushes the last words, waits briefly for them, then closes', async () => {
  const g = fakeGemini();
  const seen: any[] = [];
  const live = new LiveTranscriber({ onMessage: m => seen.push(m), onFail: () => {} }, g.deps);
  await live.start();
  live.push(speech());
  const stopping = live.stop(1500);
  assert.ok(g.sessions[0].sent.at(-1).audioStreamEnd);
  g.sessions[0].message({ serverContent: { inputTranscription: { text: 'Last words.' } } });
  await stopping;
  assert.ok(g.sessions[0].closed);
  assert.equal(seen.length, 1);
});

test('stopped before the socket opened: the late session is closed and gets no audio', async () => {
  let open!: (s: any) => void;
  const sent: any[] = [];
  let closed = false;
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {} }, {
    getToken: async () => ({ token: 't', model: 'm' }),
    connect: () => new Promise(r => { open = r; }),
  });
  const starting = live.start();
  live.push(speech());
  await new Promise(r => setTimeout(r, 0));
  await live.stop(0);
  open({ sendRealtimeInput: (x: any) => sent.push(x), close: () => { closed = true; } });
  await starting.catch(() => {});
  assert.ok(closed);
  assert.equal(sent.length, 0);
});

test('a connection that never opens times out, so captions can fall back', async () => {
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {} }, {
    getToken: async () => ({ token: 't', model: 'm' }),
    connect: () => new Promise(() => {}),
  }, { connectTimeoutMs: 20 });
  await assert.rejects(live.start());
});

test('an error before setup does not start a second, overlapping connection', async () => {
  let connects = 0;
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {} }, {
    getToken: async () => ({ token: 't', model: 'm' }),
    connect: async ({ onClose }) => {
      connects++;
      if (connects === 1) { onClose(); throw new Error('refused'); } // the SDK calls onclose, then rejects
      return { sendRealtimeInput: () => {}, close: () => {} };
    },
  });
  await live.start();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(connects, 2);
});

test('before switching sessions it reports a break, so the line being spoken is kept', async () => {
  const g = fakeGemini();
  const order: string[] = [];
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {}, onBreak: () => order.push('break') }, g.deps);
  await live.start();
  const connect = g.deps.connect;
  g.deps.connect = async o => { order.push('connect'); return connect(o); };
  g.sessions[0].message({ goAway: {} });
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(order, ['break', 'connect']);
});

test('stopping when the room is already quiet closes at once instead of waiting', async () => {
  const g = fakeGemini();
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {} }, g.deps);
  await live.start();
  const t = Date.now();
  await live.stop(1500);
  assert.ok(Date.now() - t < 100);
  assert.ok(g.sessions[0].closed);
});

test('reports whether audio was left undelivered (stopped mid-reconnect), so the caller can upload it another way', async () => {
  const g = fakeGemini();
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => {} }, g.deps);
  await live.start();
  g.deps.connect = () => new Promise(() => {});
  g.sessions[0].message({ goAway: {} });
  live.push(speech());
  assert.equal(await live.stop(0), false, 'not everything reached Gemini');
});

test('a server that keeps accepting then dropping is not hammered: it backs off, then gives up so clips take over', async () => {
  const g = fakeGemini();
  let failed = 0;
  const live = new LiveTranscriber({ onMessage: () => {}, onFail: () => { failed++; } }, g.deps, { backoffMs: 5 });
  await live.start();
  for (let i = 0; i < 10 && !failed; i++) {
    g.sessions.at(-1)!.close(); // accepted, then closed straight away (quota, concurrency…)
    await new Promise(r => setTimeout(r, 60));
  }
  assert.equal(failed, 1);
  assert.ok(g.tokens() <= 4, 'tokens minted: ' + g.tokens());
});
