import type { Mode, Session } from '../types';
import { findTime } from '../notes/doc';

export type Card = { id: string; sessionId: string; sessionTitle: string; mode: Mode; kind: 'term' | 'qa'; front: string; back: string; quote: string; at: number | null };
export type Progress = Record<string, { box: number; due: number }>;

const DAY = 86_400_000;
const intervals = [1, 3, 7, 16, 35]; // days after each correct answer in a row

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Study cards are the key terms and check-yourself questions of the chosen sessions' notes (all of them if `chosen` is left out). */
export function cardsFrom(sessions: Session[], chosen?: readonly string[]): Card[] {
  return sessions.filter(s => !chosen || chosen.includes(s.id)).flatMap(session => (session.notes?.sections ?? []).flatMap(section =>
    section.kind === 'term' || section.kind === 'qa' ? section.items.filter(i => i.detail).map(item => ({
      id: session.id + ':' + hash(section.kind + item.text), sessionId: session.id, sessionTitle: session.title, mode: session.mode,
      kind: section.kind as 'term' | 'qa', front: item.text, back: item.detail!, quote: item.quote, at: findTime(item.quote, session.captions),
    })) : []));
}

export type Topic = { id: string; title: string; mode: Mode; count: number };
/** Sessions whose notes can make cards, newest first, with how many cards each would make. */
export const topicsFrom = (sessions: Session[]): Topic[] => sessions
  .map(s => ({ id: s.id, title: s.title, mode: s.mode, count: cardsFrom([s]).length })).filter(t => t.count > 0);

export const dueCards = (cards: Card[], progress: Progress, now = Date.now()) =>
  cards.filter(card => (progress[card.id]?.due ?? 0) <= now);

export function review(progress: Progress, id: string, gotIt: boolean, now = Date.now()): Progress {
  const box = gotIt ? (progress[id] ? progress[id].box + 1 : 1) : 0;
  const days = gotIt ? intervals[Math.min(box, intervals.length) - 1] : 0;
  return { ...progress, [id]: { box, due: now + days * DAY } };
}
