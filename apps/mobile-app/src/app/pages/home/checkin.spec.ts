import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VOICE_OPTIONS,
  dayKey,
  readAnswer,
  saveAnswer,
  suggestionFor,
} from './checkin';

function memoryStorage(initial: string | null = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next; },
    peek: () => value,
  };
}

test('every answer has a stable option row', () => {
  assert.deepEqual(VOICE_OPTIONS.map(o => o.id), ['tired', 'fine', 'strong']);
});

test('tired maps to a five minute drone on the metronome page', () => {
  const s = suggestionFor('tired');
  assert.equal(s.name, 'Rest, then drone');
  assert.equal(s.minutes, 5);
  assert.equal(s.route, '/metronome');
  assert.equal(s.raga, undefined);
});

test('fine maps to the gentle warm-up on the sing page', () => {
  const s = suggestionFor('fine');
  assert.equal(s.name, 'Gentle warm-up');
  assert.equal(s.minutes, 8);
  assert.equal(s.route, '/sing');
});

test('strong maps to the raga, defaulting to Yaman', () => {
  assert.equal(suggestionFor('strong').name, 'Yaman');
  assert.equal(suggestionFor('strong').raga, 'Yaman');
  assert.equal(suggestionFor('strong', 'Bhairav').name, 'Bhairav');
  assert.equal(suggestionFor('strong', 'Bhairav').route, '/practice');
});

test('dayKey uses the local calendar day', () => {
  const evening = new Date(2026, 11, 2, 23, 30);
  assert.equal(dayKey(evening), '2026-12-02');
  assert.equal(dayKey(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
});

test('no stored answer returns null', () => {
  assert.equal(readAnswer(memoryStorage(), new Date(2026, 11, 2)), null);
});

test('malformed storage falls back to null instead of throwing', () => {
  assert.equal(readAnswer(memoryStorage('not json'), new Date(2026, 11, 2)), null);
  assert.equal(readAnswer(memoryStorage('{"date":"2026-12-02"}'), new Date(2026, 11, 2)), null);
  assert.equal(readAnswer(memoryStorage('{"date":"2026-12-02","answer":"loud"}'), new Date(2026, 11, 2)), null);
});

test('an answer from yesterday is ignored', () => {
  const storage = memoryStorage();
  saveAnswer(storage, 'fine', new Date(2026, 11, 1, 20, 0));
  assert.equal(readAnswer(storage, new Date(2026, 11, 2, 19, 0)), null);
});

test('the same day round-trips the answer', () => {
  const storage = memoryStorage();
  saveAnswer(storage, 'strong', new Date(2026, 11, 2, 7, 0));
  assert.equal(readAnswer(storage, new Date(2026, 11, 2, 21, 0)), 'strong');
});

test('storage failures do not break saving', () => {
  const throwing = { setItem: () => { throw new Error('quota'); } };
  assert.doesNotThrow(() => saveAnswer(throwing, 'fine', new Date(2026, 11, 2)));
});
