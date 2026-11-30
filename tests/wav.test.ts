import { test } from 'vitest';
import assert from 'node:assert/strict';
import { Chunker, downsample, encodePcm16, encodeWav, RATE } from '../src/capture/wav';

const tone = (seconds: number, amplitude: number) => Float32Array.from({ length: seconds * RATE }, (_, i) => amplitude * Math.sin(i / 5));

test('the WAV header describes 16 kHz mono 16-bit audio', () => {
  const bytes = encodeWav(new Float32Array(RATE));
  const view = new DataView(bytes.buffer);
  assert.equal(String.fromCharCode(...bytes.subarray(0, 4)), 'RIFF');
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(40, true), RATE * 2);
  assert.equal(bytes.length, 44 + RATE * 2);
});

test('downsampling 48 kHz to 16 kHz keeps a third of the samples', () => {
  assert.equal(downsample(new Float32Array(48000), 48000).length, 16000);
});

test('clips cut at a pause after the minimum length, and always by the maximum', () => {
  const chunker = new Chunker(6, 10);
  assert.equal(chunker.push(tone(5, 0.3)), null);
  assert.equal(chunker.push(tone(1.5, 0.3)), null, 'no cut while still speaking');
  const atPause = chunker.push(tone(0.3, 0));
  assert.ok(atPause && Math.abs(atPause.samples.length / RATE - 6.8) < 0.01);
  assert.ok(atPause.loudest > 0.1);
  assert.equal(chunker.push(tone(9, 0.3)), null);
  const forced = chunker.push(tone(1, 0.3));
  assert.equal(forced?.samples.length, 10 * RATE);
  assert.equal(chunker.flush(), null);
});

test('fallback clips: a pause after 8 s cuts, nothing runs past 12 s (about 5–7 requests a minute, easier on the free tier)', () => {
  const chunker = new Chunker();
  assert.equal(chunker.push(tone(5.2, 0.3)), null);
  assert.equal(chunker.push(tone(0.3, 0)), null, 'too short to cut yet');
  assert.equal(chunker.push(tone(2.7, 0.3)), null);
  const atPause = chunker.push(tone(0.3, 0));
  assert.ok(atPause && atPause.samples.length / RATE < 8.6);
  assert.equal(chunker.push(tone(11, 0.3)), null);
  assert.equal(chunker.push(tone(1, 0.3))?.samples.length, 12 * RATE);
});

test('live frames are 16-bit PCM: 100 ms at 16 kHz is 3,200 bytes, clamped to the 16-bit range', () => {
  const bytes = encodePcm16(Float32Array.from({ length: RATE / 10 }, (_, i) => (i === 0 ? 2 : i === 1 ? -2 : 0)));
  assert.equal(bytes.length, 3200);
  const view = new DataView(bytes.buffer);
  assert.equal(view.getInt16(0, true), 32767);
  assert.equal(view.getInt16(2, true), -32768);
});
