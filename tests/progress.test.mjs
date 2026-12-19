import test from 'node:test';
import assert from 'node:assert/strict';
import { recordAnswer, localDateKey, recordActivity, streakDays, recentDays } from '../progress.js';
import { normalizeRows, quizCandidates, calcStats } from '../core.js';

test('three consecutive correct answers mark a word mastered, and a mistake removes mastery', () => {
  let progress = {};
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    progress = recordAnswer(progress, 'quiver', true, 1000 + attempt);
    assert.equal(progress.quiver.streak, attempt);
    assert.equal(progress.quiver.correct, attempt);
    assert.equal(progress.quiver.mastered, attempt === 3);
    assert.equal(progress.quiver.lastSeen, 1000 + attempt);
  }
  progress = recordAnswer(progress, 'quiver', false, 2000);
  assert.deepEqual(progress.quiver, { correct: 3, wrong: 1, streak: 0, mastered: false, lastSeen: 2000 });
  progress = recordAnswer(progress, 'quiver', true, 3000);
  assert.equal(progress.quiver.streak, 1);
  assert.equal(progress.quiver.mastered, false);
});

test('recordAnswer leaves its input and unrelated entries unchanged', () => {
  const input = Object.freeze({ quiver: Object.freeze({ correct: 1, wrong: 2, streak: 1, lastSeen: 1, mastered: false }), other: Object.freeze({ correct: 2 }) });
  const next = recordAnswer(input, 'quiver', true, 42);
  assert.equal(next.quiver.correct, 2);
  assert.equal(input.quiver.correct, 1);
  assert.equal(next.other, input.other);
  assert.equal(next.quiver.lastSeen, 42);
});

test('prototype property names are safe vocabulary ids, including after JSON roundtrip', () => {
  let progress = {};
  for (const id of ['constructor', '__proto__', 'toString']) {
    progress = recordAnswer(progress, id, false, 50);
    assert.equal(progress[id].wrong, 1);
    assert.equal(Object.getPrototypeOf(progress), null);
  }
  progress = JSON.parse(JSON.stringify(progress));
  const next = recordAnswer(progress, '__proto__', true, 100);
  assert.equal(next.__proto__.wrong, 1);
  assert.equal(next.__proto__.correct, 1);
  assert.equal(next.__proto__.lastSeen, 100);
  const words = normalizeRows([['Words', 'Meaning'], ['constructor', '構築するもの'], ['__proto__', 'プロトタイプ'], ['toString', '文字列へ']]).words;
  // normalizeRows lowercases spelling ids, including the special-looking name.
  const normalizedProgress = recordAnswer(next, 'tostring', false, 100);
  assert.equal(quizCandidates(words, normalizedProgress, 'review').length, 3);
  assert.equal(calcStats(words, normalizedProgress).learned, 3);
});

test('inherited progress entries do not count as learned or mastered', () => {
  const words = normalizeRows([['Words', 'Meaning'], ['constructor', '構築するもの'], ['quiver', '震える']]).words;
  const progress = Object.create({ constructor: { correct: 9, wrong: 2, mastered: true }, quiver: { correct: 5, wrong: 1, mastered: true } });
  assert.equal(quizCandidates(words, progress, 'new').length, 2);
  assert.equal(quizCandidates(words, progress, 'review').length, 0);
  assert.deepEqual(calcStats(words, progress), { total: 2, learned: 0, mastered: 0, review: 0 });
});

test('date keys use the device-local day, including around midnight', () => {
  assert.equal(localDateKey(new Date(2026, 0, 2, 0, 0, 1)), '2026-01-02');
  assert.equal(localDateKey(new Date(2026, 11, 31, 23, 59, 59)), '2026-12-31');
  assert.throws(() => localDateKey(new Date('bad')), /日付/);
});

test('activity increments the correct local calendar day without mutating prior data', () => {
  const old = Object.freeze({ '2026-12-18': Object.freeze({ answers: 3, correct: 2 }) });
  let activity = recordActivity(old, true, new Date(2026, 11, 18, 23, 59));
  assert.equal(old['2026-12-18'].answers, 3);
  assert.deepEqual(activity['2026-12-18'], { answers: 4, correct: 3 });
  activity = recordActivity(activity, false, new Date(2026, 11, 19, 0, 1));
  assert.deepEqual(activity['2026-12-19'], { answers: 1, correct: 0 });
});

test('streak allows today to be unstarted and breaks only after a missed full day', () => {
  const activity = {
    '2026-12-15': { answers: 1, correct: 1 },
    '2026-12-16': { answers: 2, correct: 0 },
    '2026-12-17': { answers: 1, correct: 1 },
  };
  assert.equal(streakDays(activity, new Date(2026, 11, 17, 23)), 3);
  assert.equal(streakDays(activity, new Date(2026, 11, 18, 8)), 3);
  assert.equal(streakDays(activity, new Date(2026, 11, 19, 8)), 0);
  assert.equal(streakDays({ ...activity, '2026-12-18': { answers: 0, correct: 0 } }, new Date(2026, 11, 19)), 0);
});

test('recent days span calendar months and years in oldest-to-newest order', () => {
  const date = new Date(2027, 0, 2, 9);
  const activity = { '2026-12-31': { answers: 4, correct: 3 } };
  const days = recentDays(activity, 4, date);
  assert.deepEqual(days.map((day) => day.key), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(days.map((day) => [day.answers, day.correct]), [[0, 0], [4, 3], [0, 0], [0, 0]]);
  assert.ok(days.every((day) => day.date instanceof Date));
  assert.equal(date.getHours(), 9);
  assert.deepEqual(recentDays(activity, 0, date), []);
});

test('inherited activity records do not contribute to a streak or recent counts', () => {
  const activity = Object.create({ '2026-12-19': { answers: 10, correct: 10 } });
  assert.equal(streakDays(activity, new Date(2026, 11, 19)), 0);
  assert.equal(recentDays(activity, 1, new Date(2026, 11, 19))[0].answers, 0);
});
