import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SOURCE, SAMPLE_WORDS, normalizeRows, parseGviz, parseSheetSource, shuffle, buildQuestion, quizCandidates, pickSession, calcStats, loadSheet } from '../core.js';

const headers = ['Words', 'Meaning', 'Meaning(detail)', 'Pronounce', 'Example', 'Translate'];
const rows = [headers, ['quiver', '(小刻みに)震える', '揺れる、震える', 'kwívɚ', 'The leaves quivered in the wind.', '木の葉が風に揺れ動いた。']];

test('reads all six real-sheet fields and tolerates blank and incomplete rows', () => {
  const result = normalizeRows([...rows, [], ['', ''], ['unfinished'], ['', '意味だけ']]);
  assert.equal(result.skipped, 2);
  assert.equal(result.words.length, 1);
  assert.deepEqual(result.words[0], { id: 'quiver', word: 'quiver', meaning: '(小刻みに)震える', detail: '揺れる、震える', pronunciation: 'kwívɚ', example: 'The leaves quivered in the wind.', translation: '木の葉が風に揺れ動いた。' });
});

test('uses header names when columns are reordered and ignores unknown columns', () => {
  const result = normalizeRows([['Note', 'Meaning', 'Words', 'Example'], ['ignored', '改善する', 'improve', 'We improve.']]);
  assert.equal(result.words[0].word, 'improve');
  assert.equal(result.words[0].meaning, '改善する');
  assert.equal(result.words[0].example, 'We improve.');
  assert.equal(result.words[0].pronunciation, '');
});

test('fails helpfully on missing headers rather than silently treating data as vocabulary', () => {
  assert.throws(() => normalizeRows([]), /見出し/);
  assert.throws(() => normalizeRows([['English', 'Japanese'], ['word', '意味']]), /Words と Meaning/);
});

test('deduplicates spelling, merges distinct meanings, and keeps a stable progress id after edits', () => {
  const result = normalizeRows([headers, [' Take   A Break ', '休憩する', 'ひと休みする'], ['take a break', '休憩する', 'ひと休みする'], ['TAKE A BREAK', '休む', '休息する']]);
  assert.equal(result.words.length, 1);
  assert.equal(result.duplicates, 2);
  assert.equal(result.words[0].id, 'take a break');
  assert.equal(result.words[0].meaning, '休憩する / 休む');
  assert.equal(result.words[0].detail, 'ひと休みする / 休息する');
  assert.equal(normalizeRows([headers, ['take a break', '更新した意味']]).words[0].id, result.words[0].id);
  const slashes = normalizeRows([headers, ['one', '一つ / 一人'], ['one', '単一'], ['one', '一つ / 一人']]);
  assert.equal(slashes.words[0].meaning, '一つ / 一人 / 単一');
});

test('parses headers=1 and headers=0 GViz responses, sparse cells and formatted values', () => {
  const cols = headers.map((label) => ({ label }));
  const dataRows = rows.slice(1).map((row) => ({ c: row.map((v) => ({ v })) }));
  assert.equal(parseGviz({ status: 'ok', table: { cols, rows: dataRows } }).words[0].word, 'quiver');
  const explicitHeaders = rows.map((row) => ({ c: row.map((v) => ({ v })) }));
  assert.equal(parseGviz({ table: { cols: cols.map(() => ({ label: '' })), rows: explicitHeaders } }).words[0].meaning, '(小刻みに)震える');
  assert.equal(parseGviz({ table: { cols, rows: [{ c: [{ v: 'word', f: 'Word' }, { v: '意味' }, null] }] } }).words[0].word, 'Word');
  assert.throws(() => parseGviz({ status: 'error', errors: [{ message: 'Access denied' }] }), /共有設定/);
  assert.throws(() => parseGviz({}), /応答形式/);
});

test('accepts only a validated Google Sheets URL or ID and keeps the selected tab', () => {
  const id = DEFAULT_SOURCE.spreadsheetId;
  assert.deepEqual(parseSheetSource(id), DEFAULT_SOURCE);
  assert.deepEqual(parseSheetSource(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing#gid=42`), { spreadsheetId: id, gid: '42' });
  assert.equal(parseSheetSource(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=7`).gid, '7');
  for (const input of [`https://evil.example/spreadsheets/d/${id}/edit`, `http://docs.google.com/spreadsheets/d/${id}/edit`, `https://docs.google.com.evil.example/spreadsheets/d/${id}/edit`, `https://docs.google.com/spreadsheets/d/${id}/edit#gid=oops`, 'javascript:alert(1)', 'short']) {
    assert.throws(() => parseSheetSource(input));
  }
});

test('makes exactly four distinct choices with one correct answer, even with one sheet word', () => {
  const word = normalizeRows(rows).words[0];
  for (const direction of ['en-ja', 'ja-en']) {
    const question = buildQuestion(word, [word], direction, () => 0.5);
    assert.equal(question.choices.length, 4);
    assert.equal(question.choices.filter((choice) => choice.correct).length, 1);
    assert.equal(new Set(question.choices.map((choice) => choice.label)).size, 4);
    assert.equal(question.usesSample, true);
    assert.equal(question.prompt, direction === 'en-ja' ? word.word : word.meaning);
  }
});

test('uses registered choices when sufficient and handles duplicate meanings', () => {
  const question = buildQuestion(SAMPLE_WORDS[0], SAMPLE_WORDS, 'en-ja', () => 0.5);
  assert.equal(question.usesSample, false);
  const sameMeaning = SAMPLE_WORDS.slice(0, 6).map((word) => ({ ...word, meaning: '同じ意味' }));
  const supplemented = buildQuestion(sameMeaning[0], sameMeaning, 'en-ja', () => 0.5);
  assert.equal(supplemented.usesSample, true);
  assert.equal(supplemented.choices.filter((choice) => choice.label === '同じ意味').length, 1);
  // Equal Japanese prompts must not produce multiple English answers.
  const reverse = buildQuestion(sameMeaning[0], sameMeaning, 'ja-en', () => 0.5);
  assert.equal(reverse.usesSample, true);
});

test('filters new/review vocabulary and derives stats only for current sheet words', () => {
  const words = SAMPLE_WORDS.slice(0, 4);
  const progress = {
    [words[0].id]: { correct: 2, wrong: 0, mastered: true },
    [words[1].id]: { correct: 0, wrong: 1, mastered: false },
    [words[2].id]: { correct: 3, wrong: 1, mastered: true },
    removed: { correct: 100, wrong: 100, mastered: true },
  };
  assert.deepEqual(quizCandidates(words, progress, 'new'), [words[3]]);
  assert.deepEqual(quizCandidates(words, progress, 'review'), [words[1]]);
  assert.deepEqual(calcStats(words, progress), { total: 4, learned: 3, mastered: 2, review: 1 });
  assert.equal(pickSession(words, progress, 'all', 10).length, 4);
  assert.equal(pickSession(words, progress, 'review', 10).length, 1);
  assert.equal(pickSession(words, progress, 'all', 0).length, 0);
});

test('shuffle leaves original data unchanged and session sampling does not repeat words', () => {
  const original = [1, 2, 3, 4];
  const shuffled = shuffle(original, () => 0);
  assert.deepEqual(original, [1, 2, 3, 4]);
  assert.deepEqual([...shuffled].sort(), original);
  const session = pickSession(SAMPLE_WORDS, {}, 'all', 10, () => 0.5);
  assert.equal(session.length, 10);
  assert.equal(new Set(session.map((word) => word.id)).size, 10);
});

test('loader fails clearly outside a browser and validates source before any network access', async () => {
  await assert.rejects(loadSheet(DEFAULT_SOURCE), /ブラウザ/);
  assert.throws(() => loadSheet({ spreadsheetId: '../bad', gid: '' }), /URLまたはID/);
});

test('JSONP loader pins Google origin, invokes unique callback, and cleans up after success', async () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  let removed = 0;
  const scripts = [];
  globalThis.window = {};
  globalThis.document = {
    createElement: () => ({ remove() { removed += 1; } }),
    head: { append(script) { scripts.push(script); } },
  };
  try {
    const first = loadSheet(DEFAULT_SOURCE);
    const second = loadSheet({ ...DEFAULT_SOURCE, gid: '123' });
    const callbacks = scripts.map((script) => {
      const url = new URL(script.src);
      assert.equal(url.origin, 'https://docs.google.com');
      assert.equal(url.searchParams.get('headers'), '1');
      assert.ok(url.searchParams.has('_'));
      return url.searchParams.get('tqx').split('responseHandler:')[1];
    });
    assert.notEqual(callbacks[0], callbacks[1]);
    assert.equal(new URL(scripts[1].src).searchParams.get('gid'), '123');
    const payload = { status: 'ok', table: { cols: headers.map((label) => ({ label })), rows: rows.slice(1).map((row) => ({ c: row.map((v) => ({ v })) })) } };
    for (const callback of callbacks) globalThis.window[callback](payload);
    const results = await Promise.all([first, second]);
    assert.equal(results[0].words[0].word, 'quiver');
    assert.equal(removed, 2);
    assert.equal(Object.keys(globalThis.window).length, 0);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('JSONP timeout keeps no callback or script behind', async () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  let removed = false;
  globalThis.window = {};
  globalThis.document = {
    createElement: () => ({ remove() { removed = true; } }),
    head: { append() {} },
  };
  try {
    await assert.rejects(loadSheet(DEFAULT_SOURCE, { timeoutMs: 1 }), /読み込みに時間/);
    assert.equal(removed, true);
    assert.equal(Object.keys(globalThis.window).length, 0);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
